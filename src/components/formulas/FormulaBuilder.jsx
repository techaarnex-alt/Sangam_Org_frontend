import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../api';

const fields = [
  ['name', 'Formula name'], ['category', 'Category'], ['description', 'Description'],
  ['method', 'Calculation method'], ['reference', 'Clinical reference'], ['outputUnit', 'Output unit'],
];
const blank = { name: '', category: '', description: '', method: '', reference: '', expression: '',
  outputUnit: '', outputType: 'numeric', decimalPlaces: 2, dependencies: [], rules: [] };
const operators = ['+', '-', '*', '/', '^', '(', ')', 'min(', 'max(', 'pow(', 'abs(', 'sqrt(', 'round(', 'if('];

export default function FormulaBuilder({ record, revision, readOnly, busy, onSave, onClose }) {
  const [key, setKey] = useState(record?.key || '');
  const [definition, setDefinition] = useState(() => structuredClone(revision?.definition || blank));
  const [values, setValues] = useState({});
  const [expected, setExpected] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [testing, setTesting] = useState(false);
  const expression = useRef(null);
  const expectedMatches = definition.outputType === 'numeric'
    ? Number.isFinite(Number(expected)) && Number(preview?.value) === Number(expected)
    : preview?.value === expected.trim();
  const change = (key, value) => setDefinition((current) => ({ ...current, [key]: value }));
  const changeRow = (list, index, patch) => change(list, definition[list].map((row, i) => i === index ? { ...row, ...patch } : row));
  const removeRow = (list, index) => change(list, definition[list].filter((_, i) => i !== index));
  useEffect(() => { setPreview(null); }, [definition, values]);
  useEffect(() => {
    if (!definition.expression || !definition.name || !definition.category ||
        !definition.dependencies.length ||
        definition.dependencies.some(({ variable }) => !variable || !String(values[variable] ?? '').trim())) return;
    let current = true;
    const timer = setTimeout(() => api.previewFormula({ definition, values }).then((result) => {
      if (current) setPreview(result);
    }).catch((err) => {
      if (current) setPreview({ status: 'Validation needed', message: err.message });
    }), 350);
    return () => { current = false; clearTimeout(timer); };
  }, [definition, values]);
  const insert = (value) => {
    const input = expression.current;
    const start = input.selectionStart;
    change('expression', definition.expression.slice(0, start) + value + definition.expression.slice(input.selectionEnd));
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(start + value.length, start + value.length); });
  };
  async function check(previewOnly) {
    setTesting(true);
    setError('');
    try {
      if (previewOnly) setPreview(await api.previewFormula({ definition, values }));
      else {
        await api.validateFormula({ definition });
        setPreview({ status: 'Valid expression' });
      }
    } catch (err) { setError(err.message); }
    finally { setTesting(false); }
  }
  return (
    <form className="panel formula-pane" onSubmit={(e) => { e.preventDefault(); onSave(key, definition); }}>
      <h2>{readOnly ? 'Formula definition' : record ? 'Edit as new draft version' : 'New formula'}</h2>
      {record?.usages?.length > 0 && !readOnly && <p>This shared formula has {record.usages.length} mapped parameters. Current mappings stay on their approved version.</p>}
      <fieldset disabled={readOnly || busy}>
        <div className="formula-grid">
          <label>Formula key<input value={key} readOnly={Boolean(record)} required pattern="[a-z][a-z0-9\-]*" onChange={(e) => setKey(e.target.value)} /></label>
          {fields.map(([key, label]) => <label key={key}>{label}
            <input value={definition[key] || ''} required={['name', 'category'].includes(key)} onChange={(e) => change(key, e.target.value)} />
          </label>)}
          <label>Output type<select value={definition.outputType} onChange={(e) => change('outputType', e.target.value)}>
            <option value="numeric">Numeric</option><option value="category">Qualitative</option>
          </select></label>
          <label>Decimal places<input type="number" min="0" max="10" required value={definition.decimalPlaces}
            onChange={(e) => change('decimalPlaces', Number(e.target.value))} /></label>
        </div>
        <label>Expression<textarea ref={expression} className="formula-expression" rows="3" required
          value={definition.expression} onChange={(e) => change('expression', e.target.value)} /></label>
        {definition.expression && <code className="formula-syntax" aria-hidden="true">
          {definition.expression.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+(?:\.\d+)?\b|[A-Za-z_][A-Za-z_0-9]*|[+*/^()=<>-])/g)
            .map((token, index) => <span key={index} className={
              /^["']/.test(token) ? 'formula-literal' : /^\d/.test(token) ? 'formula-number'
                : /^[A-Za-z_]/.test(token) ? 'formula-variable' : undefined
            }>{token}</span>)}
        </code>}
        <div className="formula-actions">{[...operators, ...definition.dependencies.map(({ variable }) => variable).filter(Boolean)].map((op, i) =>
          <button type="button" className="secondary" key={i} onClick={() => insert(op)}>{op}</button>)}</div>
        <h3>Dependencies</h3>
        {definition.dependencies.map((row, index) => <div className="formula-grid" key={index}>
          <label>Variable<input required value={row.variable} onChange={(e) => changeRow('dependencies', index, { variable: e.target.value })} /></label>
          <label>Required unit<input value={row.requiredUnit} onChange={(e) => changeRow('dependencies', index, { requiredUnit: e.target.value })} /></label>
          <label>Source<select value={row.source || ''} onChange={(e) => changeRow('dependencies', index, { source: e.target.value || undefined })}>
            <option value="">Measured input</option><option value="constant">Method constant</option>
          </select></label>
          <label>Conversion<select value={row.conversion || ''} onChange={(e) => changeRow('dependencies', index, { conversion: e.target.value || undefined })}>
            <option value="">Standard unit conversion</option><option value="creatinine">Creatinine</option><option value="urine-mass">Urine mass</option>
          </select></label>
          {['min', 'max'].map((limit) => <label key={limit}>{limit === 'min' ? 'Minimum' : 'Maximum'}
            <input type="number" step="any" value={row[limit] ?? ''} onChange={(e) =>
              changeRow('dependencies', index, { [limit]: e.target.value === '' ? undefined : Number(e.target.value) })} />
          </label>)}
          <button type="button" className="secondary" onClick={() => removeRow('dependencies', index)}>Remove dependency</button>
        </div>)}
        <button type="button" className="secondary" onClick={() => change('dependencies', [...definition.dependencies, { variable: '', requiredUnit: '' }])}>Add dependency</button>
        <h3>Validation rules</h3>
        {(definition.rules || []).map((row, index) => <div className="formula-grid" key={index}>
          <label>Condition<input value={row.when} onChange={(e) => changeRow('rules', index, { when: e.target.value })} /></label>
          <label>Status<select value={row.status} onChange={(e) => changeRow('rules', index, { status: e.target.value })}>
            {['INVALID_INPUT', 'REVIEW_REQUIRED', 'METHOD_NOT_APPLICABLE'].map((status) => <option key={status}>{status}</option>)}
          </select></label>
          <label>Message<input value={row.message} onChange={(e) => changeRow('rules', index, { message: e.target.value })} /></label>
          <button type="button" className="secondary" onClick={() => removeRow('rules', index)}>Remove rule</button>
        </div>)}
        <button type="button" className="secondary" onClick={() => change('rules', [...(definition.rules || []), { when: '', status: 'REVIEW_REQUIRED', message: '' }])}>Add rule</button>
      </fieldset>
      <h3>Test calculation</h3>
      <div className="formula-grid">{definition.dependencies.filter(({ variable }) => variable).map((row, index) =>
        <label key={index}>{row.variable} · {row.requiredUnit || 'Unitless'}
          <input type="number" step="any" value={values[row.variable] ?? ''} onChange={(e) =>
            setValues((previous) => ({ ...previous, [row.variable]: e.target.value }))} />
        </label>)}</div>
      <label>Expected result
        <input value={expected} onChange={(event) => setExpected(event.target.value)} />
      </label>
      {preview && <p role="status">{preview.status}{preview.value !== undefined && preview.value !== '' && ' · ' + preview.value + ' ' + (preview.unit || '')}
        {preview.message && ' · ' + preview.message}</p>}
      {preview?.status === 'CALCULATED' && expected.trim() && <p role="status">
        {expectedMatches ? 'Matches expected result.' : 'Differs from expected result.'}
      </p>}
      {error && <p role="alert">{error}</p>}
      <div className="formula-actions">
        <button type="button" className="secondary" onClick={() => check(false)} disabled={testing}>Validate expression</button>
        <button type="button" onClick={() => check(true)} disabled={testing}>{testing ? 'Checking…' : 'Calculate sample'}</button>
        {!readOnly && <button type="submit" disabled={busy}>Save draft</button>}
        <button type="button" className="secondary" onClick={onClose}>Close</button>
      </div>
    </form>
  );
}
