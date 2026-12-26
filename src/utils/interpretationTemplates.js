import {
  extractPlainTextFromHtml,
  hasMeaningfulInterpretationContent,
  plainTextToHtml,
  sanitizeInterpretationHtml,
} from './sanitizeHtml';

export function createTemplateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tpl-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createBlankInterpretationTemplate(order = 0) {
  return {
    id: createTemplateId(),
    title: order === 0 ? 'Clinical Interpretation' : `Interpretation ${order + 1}`,
    contentHtml: '',
    contentFormat: 'html',
    autoLoadOnBooking: true,
    defaultVisible: true,
    order,
  };
}

export function extractTemplatesFromSettings(settings) {
  if (!settings || typeof settings !== 'object') return [];
  if (Array.isArray(settings.interpretationTemplates)) {
    return settings.interpretationTemplates
      .map((tpl, idx) => ({
        id: String(tpl.id || createTemplateId()),
        title: String(tpl.title ?? 'Clinical Interpretation'),
        contentHtml:
          tpl.contentFormat === 'plain'
            ? plainTextToHtml(tpl.contentHtml)
            : sanitizeInterpretationHtml(tpl.contentHtml),
        contentFormat: 'html',
        autoLoadOnBooking: tpl.autoLoadOnBooking !== false,
        defaultVisible: tpl.defaultVisible !== false,
        order: Number.isFinite(Number(tpl.order)) ? Number(tpl.order) : idx,
      }))
      .sort((a, b) => a.order - b.order)
      .map((tpl, idx) => ({ ...tpl, order: idx }));
  }

  // Fallback read of legacy plain-text presets without silently turning on auto-load/visibility.
  if (Array.isArray(settings.interpretations) && settings.interpretations.length > 0) {
    return settings.interpretations.map((text, idx) => ({
      id: `legacy-preset-${idx + 1}`,
      title: settings.interpretations.length === 1 ? 'Clinical Interpretation' : `Interpretation Preset ${idx + 1}`,
      contentHtml: plainTextToHtml(text),
      contentFormat: 'html',
      autoLoadOnBooking: false,
      defaultVisible: false,
      order: idx,
    }));
  }

  return [];
}

export function buildTestDesignSettingsWithTemplates(
  existingSettings,
  templates,
  { filterEmpty = true } = {},
) {
  const base = existingSettings && typeof existingSettings === 'object' ? existingSettings : {};
  const list = Array.isArray(templates) ? templates : [];
  const filtered = filterEmpty
    ? list.filter((tpl) => tpl && hasMeaningfulInterpretationContent(tpl.contentHtml))
    : list.filter(Boolean);

  const ordered = filtered.map((tpl, idx) => ({
    id: String(tpl.id || createTemplateId()).trim(),
    title: String(tpl.title ?? '').slice(0, 200),
    contentHtml: sanitizeInterpretationHtml(tpl.contentHtml),
    contentFormat: 'html',
    autoLoadOnBooking: tpl.autoLoadOnBooking !== false,
    defaultVisible: tpl.defaultVisible !== false,
    order: idx,
  }));

  const plainList = [];
  const seen = new Set();
  for (const tpl of ordered) {
    if (!hasMeaningfulInterpretationContent(tpl.contentHtml)) continue;
    const plain = extractPlainTextFromHtml(tpl.contentHtml).slice(0, 1000).trim();
    if (plain && !seen.has(plain)) {
      seen.add(plain);
      plainList.push(plain);
    }
  }

  return {
    startNewPage: Boolean(base.startNewPage),
    rows: base.rows ?? null,
    fontSize: base.fontSize ?? null,
    rowPadding: base.rowPadding ?? null,
    interpretations: plainList.slice(0, 20),
    interpretationTemplates: ordered.map((t) => ({ ...t, title: t.title.trim() })),
  };
}
