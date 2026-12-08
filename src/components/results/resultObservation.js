export function resultObservation(row) {
  const input = { reportItemId: row.reportItemId, remark: row.remark || '' };
  if (row.formulaSnapshot) return row.override ? { ...input, override: row.override } : input;
  const config = row.resultConfig;
  if (['select', 'radio', 'multi-select'].includes(config?.control)) {
    const values = config.control === 'multi-select' ? String(row.value || '').split(', ') : [row.value];
    return { ...input, optionIds: values.filter(Boolean).map((value) =>
      (config.options || []).find((option) => option.value === value || option.id === value)?.id || value) };
  }
  return { ...input, value: row.value ?? '' };
}
