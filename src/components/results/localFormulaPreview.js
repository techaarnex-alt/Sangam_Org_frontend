import engine from 'virtual:sangam-formula-engine';
import { resultObservation } from './resultObservation';

export function canPreviewLocally(tests, overrides) {
  const calculated = tests.filter((row) => row.formulaSnapshot);
  return Boolean(engine && calculated.length && !Object.keys(overrides).length &&
    !calculated.some((row) => !row.bookedServiceId || row.calculationOverride ||
      row.calculation?.status === 'OVERRIDDEN' ||
      row.formulaSnapshot.bindings?.some(({ sourceType }) => sourceType && sourceType !== 'local')));
}

export function localFormulaPreview(tests, observations) {
  const items = tests.map((row) => ({
    _id: row.reportItemId,
    bookedServiceId: row.bookedServiceId,
    parameterDefId: row.parameterDefId,
    specimenContext: row.specimenContext,
    testNameSnapshot: row.name,
    unitSnapshot: row.unit,
    formulaSnapshot: row.formulaSnapshot,
    value: observations[row.reportItemId]?.value ?? row.value,
  }));
  const results = engine.calculateReport({ items });
  return Object.fromEntries([...results].map(([id, calculation]) => [id, {
    value: calculation.value ?? '',
    calculation,
  }]));
}

export function previewSourceRows(tests) {
  const measured = tests.filter((row) => row.reportItemId && !row.formulaSnapshot);
  const calculated = tests.filter((row) => row.formulaSnapshot);
  return measured.filter((source) => calculated.some((output) => {
    const { definition, bindings } = output.formulaSnapshot;
    if (!definition || output.formulaSnapshot.disabled || definition.requiredContext) return false;
    return bindings?.some((binding) => {
      if (binding.constant != null || binding.sourceType === 'required-measurement') return false;
      if (!binding.sourceType || binding.sourceType === 'local') {
        return Boolean(binding.parameterId) && binding.parameterId === source.parameterDefId &&
          (!output.bookedServiceId || !source.bookedServiceId || output.bookedServiceId === source.bookedServiceId);
      }
      // The server may resolve a cross-test binding by clinical identity when the exact test is absent.
      const dependency = definition.dependencies?.find(({ variable }) => variable === binding.variable);
      return !engine || engine.selectorMatches(binding, source) || engine.clinicalIdentityMatches(binding, source, dependency);
    });
  }));
}

export function serverPreviewBody(sources, observations) {
  const items = sources.flatMap((row) => {
    const value = observations[row.reportItemId]?.value;
    if (value === undefined || String(value ?? '').trim() === String(row.value ?? '').trim()) return [];
    const { remark: _remark, ...observation } = resultObservation({ ...row, value });
    return [observation];
  });
  return items.length ? JSON.stringify({ items }) : null;
}
