export const defaultReportLayout = {
  top: 52, side: 12, x: 0, y: 0, rows: 7, fontSize: 14, rowPadding: 3.3,
  nameWidth: 30, showInterpretation: true, showSignature: true, showLogo: false, showWatermark: true,
};

export function paginateReport(rows, getDepartment, design, layout, interpretation) {
  const sections = [];
  for (const row of rows) {
    const department = getDepartment(row);
    const testId = row.bookableTestId || row.testId;
    const testLayout = design?.tests?.[testId] ?? design?.tests?.[row.testId];
    const last = sections.at(-1);
    const isolated = Boolean(testLayout?.startNewPage || testLayout?.rows != null || testLayout?.fontSize != null || testLayout?.rowPadding != null);
    const split = isolated && !last?.isolated || isolated && last?.testId !== testId;
    if (last && last.department === department && !split && (!last.isolated || last.testId === testId)) {
      last.rows.push(row);
    } else {
      sections.push({ department, rows: [row], testId, isolated, testLayout });
    }
  }

  const pages = [];
  for (const section of sections) {
    const fontSize = section.testLayout?.fontSize ?? layout?.fontSize;
    const rowPadding = section.testLayout?.rowPadding ?? layout?.rowPadding;
    const rowHeight = (fontSize ?? 14) * 1.3 * 25.4 / 96 + (rowPadding ?? 3.3) * 2;
    const capacity = layout || section.isolated
      ? Math.max(1, Math.floor((225 - (layout?.top ?? 52) - Math.max(0, layout?.y ?? 0)) / rowHeight)) : 7;
    const limit = Math.min(capacity, section.testLayout?.rows ?? layout?.rows ?? 7);
    let start = 0;
    while (start < section.rows.length) {
      let end = start;
      let used = 0;
      while (end < section.rows.length && end - start < limit) {
        const row = section.rows[end];
        const lines = Math.max(1, Math.ceil(String(row.name || '').length / 32), Math.ceil(String(row.range || '').length / 40));
        if (end > start && used + lines > limit) break;
        used += lines;
        end += 1;
      }
      pages.push({ rows: section.rows.slice(start, end),
        title: section.department.toUpperCase() + (start ? ' · CONTINUED' : ''),
        groupEnd: end === section.rows.length, fontSize, rowPadding });
      start = end;
    }
  }

  if (!pages.length) pages.push({ rows: [], title: 'CLINICAL PATHOLOGY', groupEnd: true });
  if (interpretation && layout?.showInterpretation !== false) {
    const usableLines = Math.max(10, Math.floor((195 - (layout?.top ?? 52) - Math.max(0, layout?.y ?? 0)) / 5));
    const lines = interpretation.split(/\r?\n/).flatMap((line) => line.match(/.{1,80}(?:\s|$)|.{1,80}/g) ?? ['']);
    if (interpretation.length <= 240 && lines.length <= 5 && pages.at(-1).rows.length <= 3) {
      pages.at(-1).interpretation = interpretation;
    } else {
      pages.at(-1).groupEnd = false;
      for (let start = 0; start < lines.length; start += usableLines) {
        pages.push({ rows: [], title: 'INTERPRETATION', interpretation: lines.slice(start, start + usableLines).join('\n'), groupEnd: false });
      }
      pages.at(-1).groupEnd = true;
    }
  }
  return pages;
}
