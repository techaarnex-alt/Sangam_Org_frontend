import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import FormulaLoader from './FormulaLoader';

const parameterId = (row) => String(row.id || row._id || 'primary');
const bindingIdentity = (row) => JSON.stringify([
  row.sourceType || 'local', row.sourceTestId || '', row.parameterId || '', row.masterTestId || '',
]);

function Dependency({ dependency, testId, target, formula, parameters, value, onChange }) {
  const [search, setSearch] = useState('');
  const [remote, setRemote] = useState([]);
  const [status, setStatus] = useState('idle');
  const query = useDebouncedValue(search.trim(), 250);
  const variable = dependency.variable;
  useEffect(() => {
    if (dependency.source === 'constant') return;
    let current = true;
    setStatus('loading');
    api.getDependencyCandidates(testId, target, { formulaId: formula._id, version: formula.activeVersion, variable, search: query })
      .then((rows) => { if (current) { setRemote(rows.filter((row) => row.compatible)); setStatus('ready'); } })
      .catch(() => { if (current) setStatus('error'); });
    return () => { current = false; };
  }, [testId, target, formula._id, formula.activeVersion, variable, query, dependency.source]);
  if (dependency.source === 'constant') {
    return <label>{variable} · Constant ({dependency.requiredUnit || 'unitless'})
      <input type="number" step="any" value={value?.constant ?? ''} onChange={(event) =>
        onChange(event.target.value === '' ? null : { variable, constant: Number(event.target.value) })} />
    </label>;
  }
  const local = parameters.filter((row) => parameterId(row) !== target &&
    row.name?.toLowerCase().includes(search.toLowerCase())).map((row) => ({
    name: row.name, parameterId: parameterId(row), sourceType: 'local', unit: row.unit,
  }));
  const options = new Map([...local, ...remote].map((row) => [bindingIdentity(row), row]));
  const selected = value && bindingIdentity(value);
  return (
    <fieldset>
      <legend>{variable} · {dependency.requiredUnit || 'Unitless'}</legend>
      <label>Search parameters and investigations
        <input value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      <label>Dependency source
        <select value={selected || ''} onChange={(event) => {
          const row = options.get(event.target.value);
          if (!row) return onChange(null);
          const { sourceType, parameterId: sourceId, sourceTestId, masterTestId } = row;
          onChange(sourceType === 'master' ? { variable, sourceType, masterTestId }
            : { variable, sourceType, parameterId: sourceId, ...(sourceTestId && { sourceTestId }) });
        }}>
          <option value="">Choose a source</option>
          {selected && !options.has(selected) && <option value={selected}>Saved source · {value.parameterId || value.masterTestId}</option>}
          {[...options].map(([key, row]) => <option key={key} value={key}>
            {[row.category, row.investigation || (row.sourceType === 'local' ? 'This test' : ''), row.name, row.unit, row.parameterId || row.masterTestId].filter(Boolean).join(' · ')}
          </option>)}
        </select>
      </label>
      {status === 'loading' && <FormulaLoader label="Loading dependency sources" />}
      {status === 'error' && <small role="alert">External sources could not load. Change the search to retry.</small>}
    </fieldset>
  );
}

export default function FormulaAssignment({ formulas, initial, onChange }) {
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState(initial.category || 'All');
  const [tests, setTests] = useState([]);
  const [testId, setTestId] = useState(initial.testId || '');
  const [test, setTest] = useState(null);
  const [target, setTarget] = useState(initial.parameterId || '');
  const [config, setConfig] = useState(null);
  const [formulaId, setFormulaId] = useState(initial.formulaId || '');
  const [bindings, setBindings] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [staged, setStaged] = useState([]);
  const [bulkPreview, setBulkPreview] = useState(null);
  const [bulkReview, setBulkReview] = useState([]);
  const [saved, setSaved] = useState(false);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [loadingTests, setLoadingTests] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingTest, setLoadingTest] = useState(Boolean(initial.testId));
  const formula = formulas.find((row) => row._id === formulaId && row.activeVersion);
  const version = formula?.versions.find((row) => row.number === formula.activeVersion);
  const parameters = test?.parameters?.length ? test.parameters
    : test ? [{ id: 'primary', name: test.name, unit: test.unit }] : [];

  useEffect(() => {
    let current = true;
    api.getCatalogueCategories().then((data) => {
      if (current) setCategories(data.categories || []);
    }).catch((err) => { if (current) setError(err.message); })
      .finally(() => { if (current) setLoadingCategories(false); });
    return () => { current = false; };
  }, []);
  useEffect(() => {
    let current = true;
    setLoadingTests(true);
    setTests([]);
    api.getCatalogueTests(category, { limit: 0, parameterOptions: 1 }).then((rows) => {
      if (current) setTests(rows);
    }).catch((err) => { if (current) setError(err.message); })
      .finally(() => { if (current) setLoadingTests(false); });
    return () => { current = false; };
  }, [category]);
  useEffect(() => {
    let current = true;
    setTest(null);
    setLoadingTest(Boolean(testId));
    if (!testId) return;
    api.getCatalogueTest(testId).then((row) => {
      if (!current) return;
      setTest(row);
      if (!row.parameters?.length) setTarget('primary');
    }).catch((err) => { if (current) setError(err.message); })
      .finally(() => { if (current) setLoadingTest(false); });
    return () => { current = false; };
  }, [testId]);
  useEffect(() => {
    let current = true;
    setConfig(null);
    setSaved(false);
    setBindings({});
    if (!testId || !target) { setLoadingConfig(false); return; }
    setLoadingConfig(true);
    api.getParameterResultConfig(testId, target).then((record) => {
      if (!current) return;
      setConfig(record);
      const existing = record?.draft ? record.draft.formula : record?.approved?.formula;
      if (existing) {
        setFormulaId(existing.formulaId);
        setBindings(Object.fromEntries(existing.bindings.map((binding) => {
          const { variable, sourceType, parameterId: sourceId, masterTestId, sourceTestId, constant } = binding;
          return [variable, { variable, sourceType, parameterId: sourceId, masterTestId, sourceTestId, constant }];
        })));
      }
    }).catch((err) => { if (current) setError(err.message); })
      .finally(() => { if (current) setLoadingConfig(false); });
    return () => { current = false; };
  }, [testId, target]);

  const assignment = () => ({
    formulaId, version: formula.activeVersion,
    bindings: version.definition.dependencies.map(({ variable }) => bindings[variable]).filter(Boolean),
  });
  function draftPayload(removing) {
    const currentResult = config?.draft?.result || config?.approved?.result;
    const priorManual = config?.approvalHistory?.slice().reverse().find((entry) =>
      entry.configuration?.result && entry.configuration.result.control !== 'calculated')?.configuration.result;
    const prior = removing && currentResult?.control === 'calculated' ? priorManual || currentResult : currentResult;
    const result = removing ? {
      control: prior?.control && prior.control !== 'calculated' ? prior.control : 'numeric',
      required: prior?.required ?? true,
      options: (prior?.options || []).map(({ id, label, value, reportLabel, interpretation, isActive }) =>
        ({ id: currentResult?.options?.some((option) => option.id === id) ? id : undefined, label, value, reportLabel, interpretation, isActive })),
    } : { control: 'calculated', required: prior?.required ?? true, options: [] };
    return { expectedRevision: config?.__v ?? -1, result, formula: removing ? null : assignment() };
  }

  function stage(removing) {
    const label = [test.name, parameters.find((row) => parameterId(row) === target)?.name].filter(Boolean).join(' · ');
    const entry = { testId, parameterId: target, ...draftPayload(removing) };
    const sources = Object.fromEntries((entry.formula?.bindings || []).map((binding) => {
      const source = binding.sourceType === 'local' && parameters.find((row) => parameterId(row) === binding.parameterId);
      return [binding.variable, source && [source.name, source.unit].filter(Boolean).join(' · ')];
    }));
    setStaged((previous) => [...previous.filter((row) => row.entry.testId !== testId || row.entry.parameterId !== target), { label, entry, sources }]);
    setBulkPreview(null);
  }

  async function submitBulk(preview) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const result = await api.bulkFormulaAssignments(staged.map(({ entry }) => entry), preview);
      if (preview) setBulkPreview(result);
      else {
        const savedMappings = result.flatMap((receipt) => {
          const stagedRow = staged.find(({ entry }) =>
            entry.testId === receipt.testId && entry.parameterId === receipt.parameterId);
          return stagedRow?.entry.formula ? [{ ...receipt, ...stagedRow, reviewed: false }] : [];
        });
        setBulkReview((rows) => [...rows.filter((row) => !result.some((receipt) =>
          receipt.testId === row.testId && receipt.parameterId === row.parameterId)), ...savedMappings]);
        setStaged([]);
        setBulkPreview(null);
        setTarget('');
        setNotice('Bulk mapping drafts saved. Review and approve each target configuration.');
        onChange();
      }
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function approveReviewedMappings() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const entries = bulkReview.filter((row) => row.reviewed).map(({ testId, parameterId, revision }) =>
        ({ testId, parameterId, expectedRevision: revision, reviewed: true }));
      const approved = await api.approveBulkFormulaAssignments(entries);
      setBulkReview((rows) => rows.filter((row) => !row.reviewed));
      setNotice('Approved ' + approved.length + ' reviewed mappings.');
      onChange();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function run(action) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (action === 'validate') {
        await api.validateParameterFormula(testId, target, assignment());
        setNotice('Mapping is valid. Dependency cycles are also checked at approval.');
      } else if (action === 'approve') {
        const record = await api.approveParameterConfiguration(testId, target, { expectedRevision: config.__v });
        setConfig(record);
        setSaved(false);
        setNotice('Configuration approved.');
        onChange();
      } else {
        const removing = action === 'unassign';
        const record = await api.updateParameterConfigurationDraft(testId, target, draftPayload(removing));
        setConfig(record);
        setSaved(true);
        if (removing) { setFormulaId(''); setBindings({}); }
        setNotice(removing ? 'Unassignment draft saved. Approve it to make the parameter manual.' : 'Mapping draft saved. Review it before approval.');
        onChange();
      }
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const configStatus = config?.approved?.formula ? 'Formula assigned' : 'Manual input';
  const currentFormula = config?.approved?.formula &&
    formulas.find((row) => row._id === config.approved.formula.formulaId);
  const pending = Boolean(config?.draft && (saved || JSON.stringify(config.draft) !== JSON.stringify(config.approved)));
  return (
    <section className="panel formula-pane">
      <h2>Parameter mapping</h2>
      <div className="formula-grid">
        <label><span className="formula-field-caption">Category {loadingCategories && <FormulaLoader label="Loading categories" />}</span><select disabled={busy || loadingCategories} value={category} onChange={(e) => {
          setLoadingTests(true);
          setCategory(e.target.value); setTestId(''); setTarget('');
        }}><option>All</option>{categories.map(({ name }) => <option key={name}>{name}</option>)}</select></label>
        <label><span className="formula-field-caption">Test or panel {loadingTests && <FormulaLoader label="Loading tests and panels" />}</span><select disabled={busy || loadingTests} value={testId} onChange={(e) => {
          setTest(null); setLoadingTest(Boolean(e.target.value));
          setTestId(e.target.value); setTarget('');
        }}><option value="">Choose a test</option>
          {tests.map((row) => <option key={row.id} value={row.id}>{row.name} · {row.code || row.category}</option>)}</select></label>
        <label><span className="formula-field-caption">Target parameter {(loadingTest || loadingConfig) && <FormulaLoader label={loadingTest ? 'Loading target parameters' : 'Loading parameter configuration'} />}</span><select disabled={busy || loadingTest || !test} value={target} onChange={(e) => {
          setLoadingConfig(Boolean(e.target.value));
          setTarget(e.target.value);
        }}>
          <option value="">Choose a parameter</option>
          {parameters.map((row) => <option key={parameterId(row)} value={parameterId(row)}>{row.name} {row.unit && ' · ' + row.unit}</option>)}
        </select></label>
        <label>Approved active formula<select disabled={busy || loadingConfig || !target} value={formulaId} onChange={(e) => {
          setFormulaId(e.target.value); setBindings({}); setSaved(false);
        }}><option value="">Choose a formula</option>
          {formulas.filter((row) => row.activeVersion).map((row) => <option key={row._id} value={row._id}>{row.key} · v{row.activeVersion}</option>)}
        </select></label>
      </div>
      {target && !loadingTest && !loadingConfig && <p>{configStatus}{currentFormula && ' · ' + currentFormula.key}{pending && ' · Draft pending approval'}</p>}
      {target && test && !loadingConfig && version?.definition.dependencies.map((dependency) =>
        <Dependency key={formulaId + ':' + target + ':' + dependency.variable} {...{ dependency, testId, target, formula, parameters }}
          value={bindings[dependency.variable]} onChange={(row) => {
            setBindings((current) => ({ ...current, [dependency.variable]: row })); setSaved(false);
          }} />)}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="formula-actions">
        <button type="button" disabled={busy || loadingConfig || !target || !formula} onClick={() => run('validate')}>Validate mapping</button>
        <button type="button" disabled={busy || loadingConfig || !target || !formula} onClick={() => run('save')}>Save assignment draft</button>
        <button type="button" disabled={busy || loadingConfig || !pending} onClick={() => {
          if (window.confirm('Approve the saved parameter configuration for clinical use?')) run('approve');
        }}>Approve saved draft</button>
        <button type="button" className="secondary" disabled={busy || loadingConfig || !(config?.draft?.formula || config?.approved?.formula)}
          onClick={() => run('unassign')}>Draft unassignment</button>
        <button type="button" className="secondary" disabled={busy || loadingConfig || !target || !formula}
          onClick={() => stage(false)}>Stage assignment for bulk save</button>
        <button type="button" className="secondary" disabled={busy || loadingConfig || !(config?.draft?.formula || config?.approved?.formula)}
          onClick={() => stage(true)}>Stage unassignment for bulk save</button>
      </div>
      {!!staged.length && <section>
        <h3>Staged mappings</h3>
        <ul>{staged.map(({ label, entry }, index) => <li key={JSON.stringify([entry.testId, entry.parameterId])}>
          {label} ? {entry.formula ? 'Assign' : 'Unassign'}{' '}
          <button type="button" className="secondary" disabled={busy} onClick={() => {
            setStaged((rows) => rows.filter((_, i) => i !== index)); setBulkPreview(null);
          }}>Remove</button>
        </li>)}</ul>
        {bulkPreview && <p role="status">Validated {bulkPreview.length} staged mappings.</p>}
        <div className="formula-actions">
          <button type="button" disabled={busy} onClick={() => submitBulk(true)}>Preview bulk changes</button>
          {bulkPreview && <button type="button" disabled={busy} onClick={() => {
            if (window.confirm('Save the validated mappings as drafts?')) submitBulk(false);
          }}>Save bulk drafts</button>}
        </div>
      </section>}
      {!!bulkReview.length && <section>
        <h3>Review saved assignment drafts</h3>
        {bulkReview.map((row) => {
          const assignment = row.entry.formula;
          const record = formulas.find(({ _id }) => _id === assignment.formulaId);
          return <fieldset key={JSON.stringify([row.testId, row.parameterId])}>
            <legend>{row.label}</legend>
            <p>{record?.key || assignment.formulaId} · v{assignment.version}</p>
            <ul>{assignment.bindings.map((binding) => <li key={binding.variable}>
              {binding.variable} → {binding.constant ?? (row.sources[binding.variable] ||
                [binding.sourceTestId, binding.parameterId || binding.masterTestId].filter(Boolean).join(' · '))}
            </li>)}</ul>
            <label><span>Reviewed for clinical approval</span>
              <input type="checkbox" checked={row.reviewed} disabled={busy} onChange={(event) => {
                const reviewed = event.target.checked;
                setBulkReview((rows) => rows.map((item) => item === row ? { ...item, reviewed } : item));
              }} />
            </label>
          </fieldset>;
        })}
        <button type="button" disabled={busy || !bulkReview.some((row) => row.reviewed)}
          onClick={() => {
            if (window.confirm('Approve the selected, clinically reviewed mappings?')) approveReviewedMappings();
          }}>Approve reviewed mappings</button>
      </section>}
    </section>
  );
}
