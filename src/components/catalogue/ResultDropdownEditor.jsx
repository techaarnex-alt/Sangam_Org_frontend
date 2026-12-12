import React, { useEffect, useState } from 'react';
import { api } from '../../api';

export default function ResultDropdownEditor({ testId, parameters }) {
  const [parameterId, setParameterId] = useState('');
  const [config, setConfig] = useState(null);
  const [options, setOptions] = useState([]);
  const [required, setRequired] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  function load(record) {
    const result = record?.draft?.result ?? record?.approved?.result;
    setConfig(record || {});
    setOptions((result?.options || []).map((option) => ({ ...option, key: option.id })));
    setRequired(result?.required ?? true);
    setDirty(false);
  }

  useEffect(() => {
    setConfig(null);
    setMessage('');
    if (!parameterId) return;
    let current = true;
    api.getParameterResultConfig(testId, parameterId)
      .then((record) => { if (current) load(record); })
      .catch((error) => { if (current) setMessage(error.message); });
    return () => { current = false; };
  }, [testId, parameterId]);

  function update(key, patch) {
    setOptions((previous) => previous.map((option) => option.key === key ? { ...option, ...patch } : option));
    setDirty(true);
  }

  async function submit(approve) {
    setBusy(true);
    setMessage('');
    const expectedRevision = config.__v ?? -1;
    try {
      if (approve) {
        load(await api.approveParameterConfiguration(testId, parameterId, { expectedRevision }));
        setMessage('Dropdown approved.');
      } else {
        const result = {
          control: 'select',
          required,
          options: options.map(({ id, label, value, reportLabel, interpretation, isActive }) => ({
            ...(id ? { id } : {}), label: label.trim(), value: id ? value : label.trim(),
            reportLabel: reportLabel ?? '', interpretation: interpretation ?? null, isActive,
          })),
        };
        load(await api.updateParameterResultConfig(testId, parameterId, { expectedRevision, result }));
        setMessage('Dropdown draft saved. Approve it to use it in Result Entry.');
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  const calculated = Boolean(config?.draft?.formula || config?.approved?.formula ||
    config?.draft?.result?.control === 'calculated' || config?.approved?.result?.control === 'calculated');
  const approvalPending = config?.draft?.result?.control === 'select' &&
    JSON.stringify(config.draft.result) !== JSON.stringify(config.approved?.result);
  const valid = options.some((option) => option.isActive) && options.every((option) => option.label.trim());

  return (
    <details className="catalogue-dropdown-editor">
      <summary>Result dropdown options</summary>
      <label className="form-field">
        <span className="field-label">Parameter</span>
        <select value={parameterId} disabled={busy} onChange={(event) => {
          if (!dirty || window.confirm('Discard unsaved dropdown changes?')) {
            setDirty(false);
            setParameterId(event.target.value);
          }
        }}>
          <option value="">Select parameter</option>
          {parameters.map((parameter) => <option key={parameter.id} value={parameter.id}>{parameter.name}</option>)}
        </select>
      </label>
      {message && <p role="status">{message}</p>}
      {calculated && <p>This parameter uses a formula. Its input is calculated automatically.</p>}
      {config && !calculated && (
        <fieldset disabled={busy}>
          <legend>Single-select result</legend>
          <label className="catalogue-dropdown-toggle">
            <input type="checkbox" checked={required} onChange={(event) => {
              setRequired(event.target.checked);
              setDirty(true);
            }} /> Require selection
          </label>
          {options.map((option) => (
            <div className="catalogue-dropdown-option" key={option.key}>
              <label className="form-field">
                <span className="field-label">Option label</span>
                <input maxLength={120} value={option.label} onChange={(event) => update(option.key, { label: event.target.value })} />
              </label>
              <label className="catalogue-dropdown-toggle">
                <input type="checkbox" checked={option.isActive} onChange={(event) => update(option.key, { isActive: event.target.checked })} /> Active
              </label>
              {!option.id && <button type="button" className="cat-btn-secondary" onClick={() => {
                setOptions((previous) => previous.filter((entry) => entry.key !== option.key));
                setDirty(true);
              }}>Remove</button>}
            </div>
          ))}
          <div className="catalogue-dropdown-actions">
            <button type="button" className="cat-btn-secondary" disabled={options.length >= 100} onClick={() => {
              setOptions((previous) => [...previous, { key: crypto.randomUUID(), label: '', isActive: true }]);
              setDirty(true);
            }}>Add option</button>
            <button type="button" className="cat-btn-secondary" disabled={!dirty || !valid} onClick={() => submit(false)}>Save draft</button>
            <button type="button" className="cat-btn-primary" disabled={dirty || !approvalPending}
              onClick={() => submit(true)}>Approve saved dropdown</button>
          </div>
        </fieldset>
      )}
    </details>
  );
}
