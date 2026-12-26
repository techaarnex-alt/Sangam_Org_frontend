import {
  escapeHtml,
  hasMeaningfulInterpretationContent,
  plainTextToHtml,
  sanitizeInterpretationHtml,
} from './sanitizeHtml';

/**
 * Filter patient structured interpretations for display in ReportDocument:
 * - Requires global layout.showInterpretation !== false
 * - Requires item.visible !== false
 * - Requires meaningful non-empty sanitized HTML content
 * - For partial reports (or when finalResultIds exists on Final report), excludes
 *   interpretations for booked services that have zero published parameter rows
 *   unless that booked service itself has no parameters in the report.
 */
export function selectVisibleReportInterpretations(report, layout, allRows = [], effectiveRows = []) {
  if (!report || layout?.showInterpretation === false) return [];
  if (!Array.isArray(report.interpretations) || report.interpretations.length === 0) return [];

  const isFinal = report.status === 'Final';
  const servicesWithAllRows = new Set(
    allRows.map((row) => String(row.bookedServiceId || '')).filter(Boolean),
  );
  const publishedServices = new Set(
    effectiveRows.map((row) => String(row.bookedServiceId || '')).filter(Boolean),
  );

  return [...report.interpretations]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .filter((item) => {
      if (!item || item.visible === false) return false;
      const html =
        item.contentFormat === 'plain'
          ? plainTextToHtml(item.contentHtml)
          : sanitizeInterpretationHtml(item.contentHtml);
      if (!hasMeaningfulInterpretationContent(html)) return false;

      if (isFinal) {
        const svcId = String(item.bookedServiceId || '');
        if (svcId && servicesWithAllRows.has(svcId) && !publishedServices.has(svcId)) {
          return false;
        }
      }
      return true;
    })
    .map((item) => ({
      ...item,
      contentHtml:
        item.contentFormat === 'plain'
          ? plainTextToHtml(item.contentHtml)
          : sanitizeInterpretationHtml(item.contentHtml),
    }));
}

function getSafeCssStyleText(node) {
  return node?.getAttribute?.('style') || '';
}

function serializeAttrString(el) {
  if (!el || !el.attributes) return '';
  const parts = [];
  for (const attr of el.attributes) {
    parts.push(`${attr.name}="${escapeHtml(attr.value)}"`);
  }
  return parts.length ? ' ' + parts.join(' ') : '';
}

function cloneNodeWithInnerHtml(el, innerHtml) {
  const tag = el.tagName.toLowerCase();
  return `<${tag}${serializeAttrString(el)}>${innerHtml}</${tag}>`;
}

function extractInlineAncestorChain(node, stopAtEl) {
  const chain = [];
  let cur = node.parentElement;
  while (cur && cur !== stopAtEl) {
    chain.unshift(cur);
    cur = cur.parentElement;
  }
  return chain;
}

function wrapWithInlineChain(innerHtml, chain) {
  let out = innerHtml;
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const tag = chain[i].tagName.toLowerCase();
    out = `<${tag}${serializeAttrString(chain[i])}>${out}</${tag}>`;
  }
  return out;
}

function measureFragmentHeight(probeContentEl, htmlFragment) {
  probeContentEl.innerHTML = htmlFragment;
  return probeContentEl.getBoundingClientRect().height;
}

/**
 * Split a long block element (such as a large <p> or <blockquote>) safely at word boundaries
 * while preserving inline marks and avoiding character-position slicing of HTML tags.
 */
function splitOversizedTextBlock(blockEl, probeContentEl, firstBudgetPx, fullBudgetPx) {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
      if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') return NodeFilter.FILTER_ACCEPT;
      return NodeFilter.FILTER_SKIP;
    },
  });

  const tokens = [];
  let node;
  while ((node = walker.nextNode())) {
    const chain = extractInlineAncestorChain(node, blockEl);
    if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') {
      tokens.push({ isBreak: true, html: '<br />', chain });
      continue;
    }
    const raw = node.nodeValue || '';
    const pieces = raw.match(/\S+\s*|\s+/g) || [];
    for (const piece of pieces) {
      tokens.push({ isBreak: false, html: escapeHtml(piece), chain });
    }
  }

  if (tokens.length === 0) {
    return [blockEl.outerHTML];
  }

  const renderTokensSlice = (start, end) => {
    let body = '';
    for (let i = start; i < end; i += 1) {
      body += wrapWithInlineChain(tokens[i].html, tokens[i].chain);
    }
    return cloneNodeWithInnerHtml(blockEl, body);
  };

  const chunks = [];
  let cursor = 0;
  while (cursor < tokens.length) {
    const limitPx = chunks.length === 0 ? firstBudgetPx : fullBudgetPx;
    let lo = cursor + 1;
    let hi = tokens.length;
    let best = cursor + 1;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const html = renderTokensSlice(cursor, mid);
      const h = measureFragmentHeight(probeContentEl, html);
      if (h <= limitPx) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    chunks.push(renderTokensSlice(cursor, best));
    cursor = best;
  }

  return chunks;
}

/**
 * Group table body rows so rows connected by rowspan > 1 stay together cleanly.
 */
function buildRowspanAwareGroups(rows) {
  const groups = [];
  let idx = 0;
  while (idx < rows.length) {
    let groupEnd = idx;
    let remainingExtraRows = 0;
    for (let r = idx; r <= groupEnd && r < rows.length; r += 1) {
      const row = rows[r];
      let maxSpan = 1;
      for (const cell of row.cells || []) {
        const span = Number.parseInt(cell.getAttribute('rowspan') || '1', 10);
        if (Number.isFinite(span) && span > maxSpan) maxSpan = span;
      }
      const targetEnd = Math.min(rows.length - 1, r + maxSpan - 1);
      if (targetEnd > groupEnd) groupEnd = targetEnd;
      remainingExtraRows = groupEnd - r;
    }
    groups.push(rows.slice(idx, groupEnd + 1));
    idx = groupEnd + 1 + Math.max(0, remainingExtraRows * 0);
  }
  return groups;
}

/**
 * Split a table along valid row-group boundaries, repeating header rows on continuation tables
 * and preserving colgroup widths, table border presets, cell alignment, and cell backgrounds.
 */
function splitTableByRows(tableEl, probeContentEl, firstBudgetPx, fullBudgetPx) {
  const colgroup = tableEl.querySelector(':scope > colgroup')?.outerHTML || '';
  const explicitThead = tableEl.querySelector(':scope > thead');
  const explicitTbody = tableEl.querySelector(':scope > tbody');
  const allRows = Array.from(tableEl.querySelectorAll('tr'));
  if (allRows.length === 0) return [tableEl.outerHTML];

  let headerRows = [];
  let bodyRows = [];
  if (explicitThead) {
    headerRows = Array.from(explicitThead.querySelectorAll(':scope > tr'));
    bodyRows = explicitTbody
      ? Array.from(explicitTbody.querySelectorAll(':scope > tr'))
      : allRows.filter((r) => !explicitThead.contains(r));
  } else {
    // Tiptap tables render header cells (<th>) inside <tbody> on the first row when Header Row is enabled.
    const firstRowCells = Array.from(allRows[0].cells || []);
    const firstIsHeader = firstRowCells.length > 0 && firstRowCells.every((c) => c.tagName === 'TH');
    if (firstIsHeader && allRows.length > 1) {
      headerRows = [allRows[0]];
      bodyRows = allRows.slice(1);
    } else {
      bodyRows = allRows;
    }
  }

  if (bodyRows.length === 0) return [tableEl.outerHTML];

  const rowGroups = buildRowspanAwareGroups(bodyRows);
  const theadHtml = headerRows.length
    ? `<thead>${headerRows.map((r) => r.outerHTML).join('')}</thead>`
    : '';
  const wrapTable = (groupsSlice) => {
    const tbodyHtml = `<tbody>${groupsSlice.flat().map((r) => r.outerHTML).join('')}</tbody>`;
    return `<table${serializeAttrString(tableEl)}>${colgroup}${theadHtml}${tbodyHtml}</table>`;
  };

  const parts = [];
  let cursor = 0;
  while (cursor < rowGroups.length) {
    const budgetPx = parts.length === 0 ? firstBudgetPx : fullBudgetPx;
    let end = cursor;
    let lastValidEnd = cursor;

    while (end < rowGroups.length) {
      const candidateHtml = wrapTable(rowGroups.slice(cursor, end + 1));
      const h = measureFragmentHeight(probeContentEl, candidateHtml);
      if (h <= budgetPx) {
        lastValidEnd = end + 1;
        end += 1;
      } else {
        break;
      }
    }

    if (lastValidEnd === cursor) {
      // If a single row group cannot fit even the remaining height of page 0,
      // push table to a fresh continuation sheet if this was page 0 with smaller remaining space.
      if (parts.length === 0 && firstBudgetPx < fullBudgetPx * 0.92) {
        const freshHeight = measureFragmentHeight(probeContentEl, wrapTable(rowGroups.slice(cursor, cursor + 1)));
        if (freshHeight <= fullBudgetPx) {
          parts.push({ deferredToFreshPage: true, html: null });
          // Switch subsequent slices to fullBudgetPx by treating next iteration cleanly
          const restParts = splitTableGroupsFromFresh(rowGroups.slice(cursor), wrapTable, probeContentEl, fullBudgetPx);
          return [...parts, ...restParts];
        }
      }
      // Oversized single row/rowspan group taller than a full sheet: emit safely alone so no rows are dropped.
      parts.push({ html: wrapTable(rowGroups.slice(cursor, cursor + 1)) });
      cursor += 1;
    } else {
      parts.push({ html: wrapTable(rowGroups.slice(cursor, lastValidEnd)) });
      cursor = lastValidEnd;
    }
  }

  return parts.map((p) => (p && typeof p === 'object' ? p : { html: p }));
}

function splitTableGroupsFromFresh(rowGroups, wrapTable, probeContentEl, fullBudgetPx) {
  const parts = [];
  let cursor = 0;
  while (cursor < rowGroups.length) {
    let end = cursor;
    let lastValidEnd = cursor;
    while (end < rowGroups.length) {
      const h = measureFragmentHeight(probeContentEl, wrapTable(rowGroups.slice(cursor, end + 1)));
      if (h <= fullBudgetPx) {
        lastValidEnd = end + 1;
        end += 1;
      } else {
        break;
      }
    }
    if (lastValidEnd === cursor) {
      parts.push({ html: wrapTable(rowGroups.slice(cursor, cursor + 1)) });
      cursor += 1;
    } else {
      parts.push({ html: wrapTable(rowGroups.slice(cursor, lastValidEnd)) });
      cursor = lastValidEnd;
    }
  }
  return parts;
}

function splitListByItems(listEl, probeContentEl, firstBudgetPx, fullBudgetPx) {
  const items = Array.from(listEl.children).filter((el) => el.tagName === 'LI');
  if (items.length <= 1) return [{ html: listEl.outerHTML }];
  const tag = listEl.tagName.toLowerCase();
  const baseStart = Number.parseInt(listEl.getAttribute('start') || '1', 10) || 1;

  const wrapSlice = (startIdx, endIdx) => {
    const startAttr = tag === 'ol' && baseStart + startIdx > 1 ? ` start="${baseStart + startIdx}"` : '';
    const attrs = serializeAttrString(listEl).replace(/\sstart="[^"]*"/i, '');
    return `<${tag}${attrs}${startAttr}>${items.slice(startIdx, endIdx).map((li) => li.outerHTML).join('')}</${tag}>`;
  };

  const parts = [];
  let cursor = 0;
  while (cursor < items.length) {
    const budgetPx = parts.length === 0 ? firstBudgetPx : fullBudgetPx;
    let end = cursor;
    let lastValidEnd = cursor;
    while (end < items.length) {
      const h = measureFragmentHeight(probeContentEl, wrapSlice(cursor, end + 1));
      if (h <= budgetPx) {
        lastValidEnd = end + 1;
        end += 1;
      } else {
        break;
      }
    }
    if (lastValidEnd === cursor) {
      if (parts.length === 0 && firstBudgetPx < fullBudgetPx * 0.92) {
        if (measureFragmentHeight(probeContentEl, wrapSlice(cursor, cursor + 1)) <= fullBudgetPx) {
          parts.push({ deferredToFreshPage: true, html: null });
          // continue on full pages
          while (cursor < items.length) {
            let e2 = cursor;
            let best2 = cursor;
            while (e2 < items.length && measureFragmentHeight(probeContentEl, wrapSlice(cursor, e2 + 1)) <= fullBudgetPx) {
              best2 = e2 + 1;
              e2 += 1;
            }
            if (best2 === cursor) best2 = cursor + 1;
            parts.push({ html: wrapSlice(cursor, best2) });
            cursor = best2;
          }
          break;
        }
      }
      parts.push({ html: wrapSlice(cursor, cursor + 1) });
      cursor += 1;
    } else {
      parts.push({ html: wrapSlice(cursor, lastValidEnd) });
      cursor = lastValidEnd;
    }
  }
  return parts;
}

/**
 * Given rich interpretation items for a section, allocate/paginate HTML blocks into
 * page buckets: first bucket fits `firstPageBudgetPx`, subsequent buckets fit `continuationPageBudgetPx`.
 * Returns array of chunks, where chunk[0] belongs to the starting page (possibly empty if overflowed immediately)
 * and chunk[1..n] create new continuation pages!
 */
export function paginateRichInterpretationsWithDOM({
  items,
  printableWidthPx,
  firstPageBudgetPx,
  continuationPageBudgetPx,
  layoutCssVars = {},
}) {
  if (!items?.length || typeof document === 'undefined') {
    return [{ items: [] }];
  }

  // Build invisible measurement sandbox with identical .sangam-document & report-mode typography.
  const host = document.createElement('div');
  host.className = 'sangam-document';
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    left: '-20000px',
    top: '0',
    width: `${printableWidthPx}px`,
    visibility: 'hidden',
    pointerEvents: 'none',
    zIndex: '-1',
  });
  for (const [k, v] of Object.entries(layoutCssVars)) {
    if (v != null) host.style.setProperty(k, String(v));
  }

  const section = document.createElement('section');
  section.className = 'sangam-interpretation';
  section.style.margin = '0';

  const probe = document.createElement('div');
  probe.className = 'sangam-interpretation-html sangam-interpretation-report-mode';
  const bodyProbe = document.createElement('div');
  bodyProbe.className = 'sangam-interpretation-body';
  probe.appendChild(bodyProbe);
  section.appendChild(probe);
  host.appendChild(section);
  document.body.appendChild(host);

  try {
    const parserDoc = new DOMParser();
    const safeFullBudget = Math.max(80, continuationPageBudgetPx);
    const safeFirstBudget = Math.max(0, firstPageBudgetPx);

    // Flatten each item's HTML into atomic top-level blocks paired with optional heading title
    const pageBuckets = [[]];
    let currentRemainingPx = safeFirstBudget;
    const TITLE_GAP_PX = 20;

    const pushNewPage = () => {
      pageBuckets.push([]);
      currentRemainingPx = safeFullBudget;
    };

    const appendToCurrentBucket = (itemMeta, htmlChunk, isTitleContinuation = false) => {
      const bucket = pageBuckets[pageBuckets.length - 1];
      const existing = bucket.find((b) => b.itemKey === itemMeta.itemKey);
      if (existing) {
        existing.contentHtml += htmlChunk;
      } else {
        bucket.push({
          ...itemMeta,
          title: isTitleContinuation ? `${itemMeta.title} (Continued)` : itemMeta.title,
          contentHtml: htmlChunk,
        });
      }
    };

    for (let itemIdx = 0; itemIdx < items.length; itemIdx += 1) {
      const item = items[itemIdx];
      const itemKey = String(item.id || `interp-${itemIdx}`);
      const itemMeta = {
        id: item.id,
        itemKey,
        title: String(item.title || '').trim(),
        bookedServiceId: item.bookedServiceId,
        bookableTestId: item.bookableTestId,
        contentFormat: 'html',
      };

      const parsed = parserDoc.parseFromString(`<div>${item.contentHtml || ''}</div>`, 'text/html');
      const rootDiv = parsed.body.firstElementChild;
      const topBlocks = rootDiv
        ? Array.from(rootDiv.children).length > 0
          ? Array.from(rootDiv.children)
          : rootDiv.textContent?.trim()
            ? [(() => { const p = parsed.createElement('p'); p.textContent = rootDiv.textContent.trim(); return p; })()]
            : []
        : [];

      if (topBlocks.length === 0) continue;

      let titleHeightPx = 0;
      if (itemMeta.title) {
        const titleEl = parsed.createElement('div');
        titleEl.className = 'sangam-interpretation-title';
        titleEl.textContent = itemMeta.title;
        probe.insertBefore(titleEl, bodyProbe);
        bodyProbe.innerHTML = '';
        titleHeightPx = titleEl.getBoundingClientRect().height + 4;
        titleEl.remove();
      }

      let hasPlacedFirstBlockForItem = false;
      let blockIdx = 0;

      while (blockIdx < topBlocks.length) {
        const block = topBlocks[blockIdx];
        const blockTag = block.tagName.toLowerCase();
        const isHeading = /^h[1-4]$/.test(blockTag);

        // Include following sibling block when evaluating heading/item-title keep-with-next
        const extraHeadingReserve =
          !hasPlacedFirstBlockForItem && itemMeta.title ? titleHeightPx : 0;
        const marginTopSpacing =
          pageBuckets[pageBuckets.length - 1].length > 0 && !hasPlacedFirstBlockForItem ? 10 : 0;

        // If heading has a next sibling, keep heading + next block's header/first line together
        const nextSibling = topBlocks[blockIdx + 1];
        const blockHeight = measureFragmentHeight(bodyProbe, block.outerHTML);
        const keepWithNextReserve = isHeading && nextSibling ? 26 : 0;
        const neededWithTitle = blockHeight + extraHeadingReserve + marginTopSpacing + keepWithNextReserve;

        if (neededWithTitle <= currentRemainingPx) {
          appendToCurrentBucket(itemMeta, block.outerHTML, hasPlacedFirstBlockForItem && false);
          hasPlacedFirstBlockForItem = true;
          currentRemainingPx -= blockHeight + extraHeadingReserve + marginTopSpacing;
          blockIdx += 1;
          continue;
        }

        // Did NOT fit remaining current page: check if whole block fits cleanly on a fresh continuation page
        const blockFitsFullPage = blockHeight + extraHeadingReserve <= safeFullBudget;
        if (blockFitsFullPage && currentRemainingPx < safeFullBudget) {
          // If the block is a short paragraph or small table, move cleanly to a fresh page without tearing it!
          pushNewPage();
          continue;
        }

        // Block either exceeds full page height OR partially fills current page and is splittable!
        if (blockTag === 'table') {
          const availableForFirst = Math.max(
            0,
            currentRemainingPx - extraHeadingReserve - marginTopSpacing,
          );
          const tableParts = splitTableByRows(
            block,
            bodyProbe,
            availableForFirst > 56 ? availableForFirst : safeFullBudget,
            safeFullBudget,
          );
          if (tableParts[0]?.deferredToFreshPage || (availableForFirst <= 56 && currentRemainingPx < safeFullBudget)) {
            pushNewPage();
            const fullParts = splitTableByRows(
              block,
              bodyProbe,
              safeFullBudget - extraHeadingReserve,
              safeFullBudget,
            );
            fullParts.forEach((part, pIdx) => {
              if (!part?.html) return;
              if (pIdx > 0) pushNewPage();
              const usedH = measureFragmentHeight(bodyProbe, part.html);
              appendToCurrentBucket(
                itemMeta,
                part.html,
                pIdx > 0 && Boolean(itemMeta.title),
              );
              hasPlacedFirstBlockForItem = true;
              currentRemainingPx = Math.max(0, currentRemainingPx - usedH - (pIdx === 0 ? extraHeadingReserve : TITLE_GAP_PX));
            });
          } else {
            tableParts.forEach((part, pIdx) => {
              if (!part?.html) return;
              if (pIdx > 0) pushNewPage();
              const usedH = measureFragmentHeight(bodyProbe, part.html);
              appendToCurrentBucket(
                itemMeta,
                part.html,
                pIdx > 0 && Boolean(itemMeta.title),
              );
              hasPlacedFirstBlockForItem = true;
              currentRemainingPx = Math.max(0, currentRemainingPx - usedH - (pIdx === 0 ? extraHeadingReserve : TITLE_GAP_PX));
            });
          }
          blockIdx += 1;
          continue;
        }

        if (blockTag === 'ul' || blockTag === 'ol') {
          const availableForFirst = Math.max(
            0,
            currentRemainingPx - extraHeadingReserve - marginTopSpacing,
          );
          if (availableForFirst <= 40 && currentRemainingPx < safeFullBudget) {
            pushNewPage();
            continue;
          }
          const listParts = splitListByItems(block, bodyProbe, availableForFirst, safeFullBudget);
          listParts.forEach((part, pIdx) => {
            if (!part?.html) return;
            if (pIdx > 0 || part.deferredToFreshPage) pushNewPage();
            if (!part.html) return;
            const usedH = measureFragmentHeight(bodyProbe, part.html);
            appendToCurrentBucket(itemMeta, part.html, pIdx > 0);
            hasPlacedFirstBlockForItem = true;
            currentRemainingPx = Math.max(0, currentRemainingPx - usedH);
          });
          blockIdx += 1;
          continue;
        }

        if (blockTag === 'p' || blockTag === 'blockquote') {
          const availableForFirst = Math.max(
            0,
            currentRemainingPx - extraHeadingReserve - marginTopSpacing,
          );
          // Only split mid-paragraph on current page if enough room for >= 3 lines (~42px),
          // OR if the paragraph is taller than an entire fresh page!
          if (availableForFirst < 48 && currentRemainingPx < safeFullBudget && blockHeight <= safeFullBudget) {
            pushNewPage();
            continue;
          }
          const firstParaBudget =
            availableForFirst >= 48 ? availableForFirst : safeFullBudget - extraHeadingReserve;
          if (availableForFirst < 48 && currentRemainingPx < safeFullBudget) {
            pushNewPage();
          }
          const textChunks = splitOversizedTextBlock(
            block,
            bodyProbe,
            firstParaBudget,
            safeFullBudget,
          );
          textChunks.forEach((chunkHtml, cIdx) => {
            if (cIdx > 0) pushNewPage();
            const usedH = measureFragmentHeight(bodyProbe, chunkHtml);
            appendToCurrentBucket(itemMeta, chunkHtml, cIdx > 0);
            hasPlacedFirstBlockForItem = true;
            currentRemainingPx = Math.max(0, currentRemainingPx - usedH - (cIdx === 0 ? extraHeadingReserve : 0));
          });
          blockIdx += 1;
          continue;
        }

        // Fallback atomic block (e.g., <hr> or heading taller than remaining space)
        if (currentRemainingPx < safeFullBudget) {
          pushNewPage();
        }
        appendToCurrentBucket(itemMeta, block.outerHTML, false);
        hasPlacedFirstBlockForItem = true;
        currentRemainingPx = Math.max(0, currentRemainingPx - blockHeight);
        blockIdx += 1;
      }
    }

    return pageBuckets
      .map((bucket) => ({
        items: bucket.filter((entry) => hasMeaningfulInterpretationContent(entry.contentHtml)),
      }))
      .filter((bucket, idx) => idx === 0 || bucket.items.length > 0);
  } finally {
    host.remove();
  }
}
