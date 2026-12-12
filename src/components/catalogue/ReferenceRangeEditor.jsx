import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { publishClinicalConfigurationChange } from '../../utils/abnormalPresentation';

const newRange = (unit) => ({
  name: '', gender: 'All', ageUnit: 'Years', minAge: null, maxAge: null,
  low: null, high: null, includeLow: true, includeHigh: true,
  unit, display: '', source: '', notes: '', active: true,
});
const demographics = ['Male', 'Female', 'Other'];
const ageUnits = ['Days', 'Months', 'Years'];
const numericFields = ['minAge', 'maxAge', 'low', 'high'];
const fields = {
  name: 'Range name', gender: 'Applicable gender', minAge: 'Minimum age',
  maxAge: 'Maximum age', ageUnit: 'Age unit', low: 'Minimum result',
  high: 'Maximum result', includeLow: 'Include lower boundary', includeHigh: 'Include upper boundary',
  unit: 'Measurement unit', display: 'Display range', source: 'Reference source',
  notes: 'Clinical notes', active: 'Active',
};
const toNumber = (value) => value === '' ? null : Number(value);

export default function ReferenceRangeEditor({ testId, parameters }) {
  const [parameterId, setParameterId] = useState('');
  const [parameterSearch, setParameterSearch] = useState('');
  const [rangeFilter, setRangeFilter] = useState({ search: '', gender: '', age: '', active: '', approval: '' });
  const [config, setConfig] = useState(null);
  const [ranges, setRanges] = useState([]);
  const [reason, setReason] = useState('');
  const [flaggingEnabled, setFlaggingEnabled] = useState(true);
  const [sample, setSample] = useState({ gender: 'Male', age: null, ageUnit: 'Years', value: '' });
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setConfig(null);
    setPreview(null);
    setMessage('');
    setReason('');
    setDirty(false);
    if (!parameterId) return;
    let current = true;
    api.getReferenceRanges(testId, parameterId).then((data) => {
      if (!current) return;
      setConfig(data);
      setRanges(data.draft?.ranges || data.approved?.ranges || []);
      setFlaggingEnabled((data.draft || data.approved)?.flaggingEnabled !== false);
    }).catch((error) => {
      if (current) setMessage(error.message);
    });
    return () => { current = false; };
  }, [testId, parameterId, reload]);

  function update(next) {
    setRanges(next);
    setDirty(true);
    setPreview(null);
  }

  async function run(action) {
    setBusy(true);
    setMessage('');
    try {
      if (action === 'preview') {
        setPreview(await api.previewReferenceRanges(testId, parameterId, { ranges, ...sample }));
      } else {
        const body = { expectedRevision: config.revision, reason };
        if (action === 'save') {
          await api.saveReferenceRanges(testId, parameterId, { ...body, ranges, flaggingEnabled });
        } else {
          await api.approveReferenceRanges(testId, parameterId, body);
          publishClinicalConfigurationChange();
        }
        setReload((value) => value + 1);
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  const visibleParameters = parameters.filter((parameter) => parameter.id === parameterId ||
    parameter.name?.toLowerCase().includes(parameterSearch.trim().toLowerCase()));
  const visibleRanges = ranges.map((range, index) => ({ range, index })).filter(({ range }) => {
    const ageSpecific = range.minAge != null || range.maxAge != null;
    const approved = !dirty && !config?.draft && Boolean(config?.approved);
    return (!rangeFilter.search || range.name.toLowerCase().includes(rangeFilter.search.trim().toLowerCase())) &&
      (!rangeFilter.gender || range.gender === rangeFilter.gender) &&
      (!rangeFilter.age || ageSpecific === (rangeFilter.age === 'limited')) &&
      (!rangeFilter.active || range.active === (rangeFilter.active === 'active')) &&
      (!rangeFilter.approval || approved === (rangeFilter.approval === 'approved'));
  });

  return (
    <details className="editor-section">
      <summary>Reference range management</summary>
      <label className="form-field">Search parameters <input type="search" value={parameterSearch} onChange={(event) => setParameterSearch(event.target.value)} /></label>
      <label className="form-field">
        <span className="field-label">Parameter</span>
        <select value={parameterId} disabled={busy} onChange={(event) => {
          if (!dirty || window.confirm('Discard unsaved range changes?')) setParameterId(event.target.value);
        }}>
          <option value="">Select parameter</option>
          {visibleParameters.map((parameter) => <option key={parameter.id} value={parameter.id}>{parameter.name}</option>)}
        </select>
      </label>
      {message && <p role="alert">{message}</p>}
      {config && (
        <div>
          <p>{config.draft ? 'Draft awaiting approval. ' : ''}{config.approved ? 'Approved version ' + config.approved.version : 'No approved configuration'}</p>
          <label><input type="checkbox" checked={flaggingEnabled} disabled={busy} onChange={(event) => {
            setFlaggingEnabled(event.target.checked);
            setDirty(true);
          }} /> Enable abnormal flagging for this parameter</label>
          <div className="catalogue-form-grid">
            <label>Search ranges <input type="search" value={rangeFilter.search} onChange={(event) => setRangeFilter({ ...rangeFilter, search: event.target.value })} /></label>
            {[
              ['gender', 'Gender', [['All', 'Common'], ['Male', 'Male'], ['Female', 'Female']]],
              ['age', 'Age group', [['limited', 'Age-specific'], ['all', 'All ages']]],
              ['active', 'Activity', [['active', 'Active'], ['inactive', 'Inactive']]],
              ['approval', 'Approval', [['approved', 'Approved'], ['draft', 'Draft']]],
            ].map(([key, label, options]) => <label key={key}>{label}
              <select value={rangeFilter[key]} onChange={(event) => setRangeFilter({ ...rangeFilter, [key]: event.target.value })}>
                <option value="">Any</option>
                {options.map(([value, title]) => <option key={value} value={value}>{title}</option>)}
              </select>
            </label>)}
          </div>
          {visibleRanges.map(({ range, index }) => (
            <fieldset key={range.id || index} disabled={busy}>
              <legend>{range.name || 'New reference range'}</legend>
              <div className="catalogue-form-grid">
                {Object.entries(fields).map(([key, label]) => {
                  function change(value) {
                    update(ranges.map((item, position) => position === index ? { ...item, [key]: value } : item));
                  }
                  const options = key === 'gender' ? ['All', 'Male', 'Female'] : key === 'ageUnit' ? ageUnits : null;
                  return (
                    <label key={key} className="form-field">
                      <span className="field-label">{label}</span>
                      {options ? (
                        <select value={range[key]} onChange={(event) => change(event.target.value)}>
                          {options.map((option) => <option key={option}>{option}</option>)}
                        </select>
                      ) : typeof range[key] === 'boolean' ? (
                        <input type="checkbox" checked={range[key]} onChange={(event) => change(event.target.checked)} />
                      ) : numericFields.includes(key) ? (
                        <input type="number" step="any" value={range[key] ?? ''} onChange={(event) => change(toNumber(event.target.value))} />
                      ) : (
                        <input value={range[key] ?? ''} onChange={(event) => change(event.target.value)} />
                      )}
                    </label>
                  );
                })}
              </div>
              <button type="button" onClick={() => {
                if (!window.confirm('Remove this range from the draft? Approved ranges are retained in history.')) return;
                update(ranges.filter((_, position) => position !== index));
              }}>Remove range</button>
            </fieldset>
          ))}
          <button type="button" disabled={busy} onClick={() => {
            setRangeFilter({ search: '', gender: '', age: '', active: '', approval: '' });
            update([...ranges, newRange(config.unit)]);
          }}>Add range</button>
          <fieldset disabled={busy}>
            <legend>Test configuration</legend>
            <label>Gender <select value={sample.gender} onChange={(event) => setSample({ ...sample, gender: event.target.value })}>
              {demographics.map((option) => <option key={option}>{option}</option>)}
            </select></label>
            <label>Age <input type="number" min="0" step="any" value={sample.age ?? ''} onChange={(event) => setSample({ ...sample, age: toNumber(event.target.value) })} /></label>
            <label>Age unit <select value={sample.ageUnit} onChange={(event) => setSample({ ...sample, ageUnit: event.target.value })}>
              {ageUnits.map((option) => <option key={option}>{option}</option>)}
            </select></label>
            <label>Result <input value={sample.value} onChange={(event) => setSample({ ...sample, value: event.target.value })} /></label>
            <button type="button" onClick={() => run('preview')}>Validate and preview</button>
            {preview && <p role="status">{preview.review ? 'Range needs review' : [preview.display, preview.flag].filter(Boolean).join(' · ')}</p>}
          </fieldset>
          <label className="form-field">Change reason <input value={reason} onChange={(event) => setReason(event.target.value)} /></label>
          <button type="button" disabled={busy || !dirty || reason.trim().length < 3} onClick={() => run('save')}>Save draft</button>
          <button type="button" disabled={busy || dirty || !config.draft || reason.trim().length < 3} onClick={() => run('approve')}>Approve saved draft</button>
          <details>
            <summary>Change history</summary>
            {config.history.length === 0 ? <p>No changes recorded.</p> : config.history.slice().reverse().map((entry, index) => (
              <details key={index}>
                <summary>{entry.action} · {new Date(entry.after.approvedAt || entry.after.modifiedAt).toLocaleString()} · {entry.after.approvalReason || entry.after.reason}</summary>
                <pre>{JSON.stringify({ previous: entry.before, updated: entry.after }, null, 2)}</pre>
              </details>
            ))}
          </details>
        </div>
      )}
    </details>
  );
}
