import React, { useEffect, useRef, useState, useTransition } from 'react';
import FormulaLoader from './FormulaLoader';
import {
  LuArchive,
  LuCalculator,
  LuCheck,
  LuChevronLeft,
  LuChevronRight,
  LuCopy,
  LuFileUp,
  LuFolderOpen,
  LuHistory,
  LuLibraryBig,
  LuLink,
  LuListChecks,
  LuPause,
  LuPencil,
  LuPlay,
  LuPlus,
  LuRefreshCw,
  LuTrash2,
} from 'react-icons/lu';
import { RiFormula } from 'react-icons/ri';
import { api } from '../../api';
import { useApp } from '../../context/AppContext';
import FormulaBuilder from './FormulaBuilder';
import FormulaAssignment from './FormulaAssignment';
import './FormulaManagement.css';

const pageSize = 15;
const latest = (record) => record.versions.at(-1);
const statusOf = (record) => record.archivedAt ? 'Archived' : record.activeVersion ? 'Active'
  : latest(record).approvedAt ? 'Approved inactive' : 'Draft';
const approvedMappings = (record) => (record.usages || []).filter((usage) => usage.approved).length;
const metrics = {
  Total: () => true, Active: (r) => statusOf(r) === 'Active', Drafts: (r) => statusOf(r) === 'Draft',
  'Pending approval': (r) => !r.archivedAt && !latest(r).approvedAt,
  Assigned: (r) => approvedMappings(r) > 0, Unassigned: (r) => approvedMappings(r) === 0, Archived: (r) => Boolean(r.archivedAt),
};

export default function FormulaManagement() {
  const { currentUser } = useApp();
  const allowed = ['administrator', 'pathologist'].includes(currentUser?.role);
  const query = new URLSearchParams(window.location.search);
  const [mapping, setMapping] = useState(() => query.has('test') ? {
    testId: query.get('test'), parameterId: query.get('parameter'), category: query.get('category'),
  } : null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagePending, startPageTransition] = useTransition();
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('name');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(() => query.get('formula') || '');
  const [versionNumber, setVersionNumber] = useState(() => Number(query.get('version')) || null);
  const [editor, setEditor] = useState('');
  const [history, setHistory] = useState(null);
  const [duplicateKey, setDuplicateKey] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importPlan, setImportPlan] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewed, setReviewed] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const detailsRef = useRef(null);
  const selected = records.find((row) => row._id === selectedId);
  const revision = selected && (selected.versions.find((row) => row.number === versionNumber) || latest(selected));
  const reload = () => setRefresh((n) => n + 1);

  useEffect(() => {
    if (!allowed) return;
    let current = true;
    setLoading(true);
    api.getFormulas().then((items) => { if (current) setRecords(items); })
      .catch((err) => { if (current) setError(err.message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [allowed, refresh]);

  const filtered = records.filter((row) => {
    const definition = latest(row).definition;
    const text = [row.key, definition.name, definition.category,
      ...(row.usages || []).flatMap((usage) => [usage.testId, usage.parameterId, usage.testName, usage.parameterName])].join(' ').toLowerCase();
    return text.includes(search.trim().toLowerCase()) &&
      (!category || definition.category === category) && (!status || statusOf(row) === status);
  }).sort((a, b) => sort === 'key' ? a.key.localeCompare(b.key)
    : sort === 'recent' ? String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
      : latest(a).definition.name.localeCompare(latest(b).definition.name));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const activePage = Math.min(page, pages);
  const pendingReview = records.filter((row) => !row.archivedAt && !row.importedDraft && !latest(row).approvedAt);
  const reviewEntries = pendingReview.flatMap((row) => {
    const entry = reviewed[row._id];
    return entry?.expectedRevision === row.__v && entry?.version === latest(row).number ? [entry] : [];
  });

  async function run(action, success, next) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await action();
      next?.(result);
      setMessage(success);
      reload();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const revisionBody = { expectedRevision: selected?.__v };
  const versionBody = { ...revisionBody, version: revision?.number };
  const transition = (text, fn, payload = revisionBody) => {
    if (window.confirm(text)) run(() => fn(selectedId, payload), 'Formula updated.');
  };
  function readImport(file) {
    if (!file) return;
    setImportPlan(null);
    run(async () => {
      if (file.size > 2_000_000) throw new Error('Choose a JSON export smaller than 2 MB.');
      const rows = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      if (!Array.isArray(rows) || !rows.length || rows.length > 100) throw new Error('The export must contain 1–100 formulas.');
      const entries = rows.map(({ key, versions }) => {
        const definition = versions?.at(-1)?.definition;
        if (!key || !definition) throw new Error('Each row must include a formula key and a versioned definition.');
        return { key, definition: definition.outputType === 'category'
          ? { ...definition, outputUnit: definition.outputUnit ?? '', decimalPlaces: definition.decimalPlaces ?? 0 }
          : definition };
      });
      return { entries, preview: await api.previewFormulaImport(entries) };
    }, 'Import preview ready.', setImportPlan);
  }

  if (!allowed) return <section className="panel">Formula management requires an administrator or pathologist account.</section>;
  return (
    <div className="formula-management">
      <header className="formula-header">
        <h1><span className="formula-heading-icon"><RiFormula aria-hidden="true" /></span>Formula Management</h1>
        <div className="formula-actions">
          <button type="button" className="secondary" aria-expanded={importOpen}
            onClick={() => { setImportOpen(!importOpen); setReviewOpen(false); }}><LuFileUp aria-hidden="true" /> Import JSON drafts</button>
          <button type="button" className="secondary" aria-expanded={reviewOpen}
            onClick={() => { setReviewOpen(!reviewOpen); setImportOpen(false); }}><LuListChecks aria-hidden="true" /> Bulk approval review</button>
        </div>
      </header>
      <nav className="formula-navigation" aria-label="Formula workspace">
        <button type="button" className="secondary" aria-pressed={!mapping}
          onClick={() => setMapping(null)}><LuLibraryBig aria-hidden="true" /> Formula library</button>
        <button type="button" className="secondary" aria-pressed={Boolean(mapping)}
          onClick={() => setMapping({})}><LuLink aria-hidden="true" /> Assign formula</button>
      </nav>
      {error && <p className="formula-feedback formula-feedback-error" role="alert">{error} <button className="secondary" type="button" onClick={reload}><LuRefreshCw aria-hidden="true" /> Refresh library</button></p>}
      {message && <p className="formula-feedback" role="status">{message}</p>}
      {reviewOpen && <section className="panel formula-pane">
        <h2>Review formula versions for approval</h2>
        {pendingReview.length === 0 && <p>No draft versions are waiting for approval.</p>}
        {pendingReview.map((row) => {
          const revision = latest(row);
          const entry = { formulaId: row._id, version: revision.number, expectedRevision: row.__v };
          const checked = reviewEntries.some((item) => item.formulaId === row._id);
          return <details key={row._id}>
            <summary>{revision.definition.name} · v{revision.number}</summary>
            <pre>{JSON.stringify(revision.definition, null, 2)}</pre>
            <label><span>Reviewed for clinical approval</span>
              <input type="checkbox" checked={checked} disabled={busy || (!checked && reviewEntries.length >= 30)}
                onChange={(event) => setReviewed((current) => ({
                  ...current, [row._id]: event.target.checked ? entry : null,
                }))} />
            </label>
          </details>;
        })}
        {pendingReview.length > 0 && <button type="button" disabled={busy || !reviewEntries.length} onClick={() => {
          if (window.confirm(`Approve ${reviewEntries.length} reviewed formula versions?`)) {
            run(() => api.approveFormulaVersions(reviewEntries), 'Selected versions approved.', () => setReviewed({}));
          }
        }}><LuCheck aria-hidden="true" /> Approve reviewed versions ({reviewEntries.length})</button>}
      </section>}
      {importOpen && <section className="panel formula-pane">
        <h2>Import formula drafts</h2>
        <p>Review the export before importing. Formula definitions become drafts in this laboratory. Each version and mapping requires local review and approval.</p>
        <label>Formula JSON export<input type="file" accept=".json,application/json" disabled={busy}
          onChange={(e) => { readImport(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {importPlan && <>
          <ul>{importPlan.preview.map((row) => <li key={row.key}>{row.key} · {row.status}{row.message && ' · ' + row.message}</li>)}</ul>
          <button type="button" disabled={busy || !importPlan.preview.some((row) => row.status === 'DRAFT_READY') ||
            importPlan.preview.some((row) => row.status === 'INVALID')} onClick={() => {
            if (window.confirm('Import these definitions as unapproved drafts in your laboratory?')) run(
              () => api.importFormulaDrafts(importPlan.entries), 'Draft import complete.', () => setImportPlan(null));
          }}><LuFileUp aria-hidden="true" /> Import reviewed drafts</button>
        </>}
      </section>}
      {mapping ? <FormulaAssignment key={JSON.stringify(mapping)} initial={mapping} formulas={records} onChange={reload} /> : <>
        <div className="formula-metrics">{Object.entries(metrics).map(([label, match]) =>
          <div className="panel formula-metric" key={label}><span>{label}</span><strong>{records.filter(match).length}</strong></div>)}</div>
        <section className="panel formula-pane formula-library">
          <div className="formula-library-header">
            <h2>Formula library</h2>
            <button type="button" onClick={() => { setSelectedId(''); setEditor('new'); setHistory(null); }}><LuPlus aria-hidden="true" /> New formula</button>
          </div>
          <div className="formula-filters">
            <label>Search formulas<input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Name, key, category, test or parameter" /></label>
            <label>Category<select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
              <option value="">All categories</option>{[...new Set(records.map((row) => latest(row).definition.category))].filter(Boolean).sort().map((item) => <option key={item}>{item}</option>)}
            </select></label>
            <label>Status<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">All statuses</option>{['Active', 'Draft', 'Approved inactive', 'Archived'].map((item) => <option key={item}>{item}</option>)}
            </select></label>
            <label>Sort by<select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
              <option value="name">Name</option><option value="key">Key</option><option value="recent">Recently updated</option>
            </select></label>
          </div>
          {loading ? <FormulaLoader centered label="Loading formulas" /> : filtered.length ? <div className="table-scroll" aria-busy={pagePending}>
            <table className="app-table formula-table"><thead><tr><th scope="col">S.NO</th><th>Formula</th><th>Category</th><th>Status</th><th>Mapped parameters</th><th>Action</th></tr></thead>
              <tbody>{filtered.slice((activePage - 1) * pageSize, activePage * pageSize).map((row, index) =>
                <tr key={row._id} className={row._id === selectedId ? 'formula-row-selected' : undefined}>
                  <td>{(activePage - 1) * pageSize + index + 1}</td>
                  <td><strong>{latest(row).definition.name}</strong><small>{row.key}</small></td>
                  <td>{latest(row).definition.category}</td>
                  <td><span className="formula-status" data-status={statusOf(row)}>{statusOf(row)}</span></td>
                  <td>{approvedMappings(row)}{row.usages?.some((usage) => usage.draft && !usage.approved) && <small>Assignment draft pending approval</small>}</td>
                  <td><button type="button" className="secondary" onClick={() => {
                    setSelectedId(row._id); setVersionNumber(null); setEditor(''); setHistory(null); setDuplicateKey(null);
                    requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ block: 'nearest' }));
                  }}><LuFolderOpen aria-hidden="true" /> Open</button></td></tr>)}</tbody>
            </table></div> : <p>No formulas match these filters.</p>}
          {filtered.length > 0 && !loading && <footer className="formula-pagination">
            <span>Showing {(activePage - 1) * pageSize + 1}–{Math.min(activePage * pageSize, filtered.length)} of {filtered.length} formulas</span>
            {pages > 1 && <div className="formula-actions">
              <button className="secondary" type="button" disabled={pagePending || activePage === 1} onClick={() => startPageTransition(() => setPage(activePage - 1))}><LuChevronLeft aria-hidden="true" /> Previous</button>
              <span>Page {activePage} of {pages}</span>
              <button className="secondary" type="button" disabled={pagePending || activePage === pages} onClick={() => startPageTransition(() => setPage(activePage + 1))}>Next <LuChevronRight aria-hidden="true" /></button>
              {pagePending && <FormulaLoader label="Updating formula page" />}
            </div>}
          </footer>}
        </section>
        {selected && <section ref={detailsRef} className="panel formula-pane formula-details">
          <h2>{revision.definition.name}</h2>
          {revision.definition.requiredContext && <p role="status">
            Assignment requires verified {revision.definition.requiredContext === 'urine-specimen' ? 'urine collection details' : 'collection demographics'}.
          </p>}
          <label>Version history<select value={revision.number} onChange={(e) => { setVersionNumber(Number(e.target.value)); setEditor(''); }}>
            {selected.versions.map((row) => <option key={row.number} value={row.number}>Version {row.number} · {row.approvedAt ? 'Approved' : 'Draft'}</option>)}
          </select></label>
          {!!selected.usages?.length && <details><summary>Parameter mappings ({approvedMappings(selected)} approved)</summary><ul>
            {selected.usages.map((usage) => <li key={JSON.stringify([usage.testId, usage.parameterId])}>
              <button type="button" className="secondary" onClick={() => setMapping({ ...usage, formulaId: selectedId })}>
                {usage.testName || usage.testId} · {usage.parameterName || usage.parameterId}{usage.approved ? ' · Approved' : ' · Draft'}
              </button></li>)}</ul></details>}
          <div className="formula-actions">
            <button type="button" onClick={() => setEditor('view')}><LuCalculator aria-hidden="true" /> View and test</button>
            {selected.importedDraft ? <button type="button" disabled={busy} onClick={() => run(
              () => api.importFormulaDraft(selectedId), 'Imported as a draft.', (row) => setSelectedId(row._id))}><LuFileUp aria-hidden="true" /> Import draft</button> : <>
              {!selected.archivedAt && <>
                <button type="button" onClick={() => setEditor('edit')}><LuPencil aria-hidden="true" /> Edit as draft</button>
                {!revision.approvedAt && <button type="button" disabled={busy}
                  onClick={() => transition('Approve this formula version for clinical use?', api.approveFormula, versionBody)}><LuCheck aria-hidden="true" /> Approve version</button>}
                {revision.approvedAt && selected.activeVersion !== revision.number && <button type="button" disabled={busy}
                  onClick={() => transition('Activate this approved version?', api.activateFormula, versionBody)}><LuPlay aria-hidden="true" /> Activate version</button>}
                {selected.activeVersion && <button type="button" onClick={() => setMapping({ formulaId: selectedId })}><LuLink aria-hidden="true" /> Assign to parameter</button>}
                {selected.activeVersion && <button type="button" disabled={busy}
                  onClick={() => transition('Deactivate this formula?', api.deactivateFormula)}><LuPause aria-hidden="true" /> Deactivate</button>}
                <button type="button" disabled={busy} onClick={() => transition('Archive this formula?', api.archiveFormula)}><LuArchive aria-hidden="true" /> Archive</button>
                {!selected.versions.some((row) => row.approvedAt) && !selected.usages?.length &&
                  <button type="button" disabled={busy} onClick={() => {
                    if (window.confirm('Permanently delete this unused draft?')) run(() => api.deleteFormula(selectedId, revisionBody),
                      'Draft deleted.', () => { setSelectedId(''); setEditor(''); });
                  }}><LuTrash2 aria-hidden="true" /> Delete draft</button>}
              </>}
              <button type="button" className="secondary" onClick={() => setDuplicateKey(selected.key + '-copy')}><LuCopy aria-hidden="true" /> Duplicate version</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => run(
                () => api.getFormulaAudit(selectedId), 'Audit history loaded.', setHistory)}><LuHistory aria-hidden="true" /> Audit history</button>
            </>}
          </div>
          {duplicateKey !== null && <form className="formula-actions" onSubmit={(e) => {
            e.preventDefault();
            run(() => api.duplicateFormula(selectedId, { key: duplicateKey, version: revision.number }), 'Draft duplicated.',
              (row) => { setSelectedId(row._id); setDuplicateKey(null); setVersionNumber(null); setEditor(''); });
          }}><label>New formula key<input value={duplicateKey} required onChange={(e) => setDuplicateKey(e.target.value)} /></label>
            <button type="submit" disabled={busy}><LuCopy aria-hidden="true" /> Create duplicate</button></form>}
          {history && (history.length ? <ul>{history.map((row) => <li key={row._id}>
            <details><summary>{new Date(row.occurredAt).toLocaleString()} · {row.action} · {row.actorId || 'System'}</summary>
              <pre>{JSON.stringify({ before: row.beforeJson, after: row.afterJson }, null, 2)}</pre>
            </details></li>)}</ul> : <p>No audit events recorded.</p>)}
        </section>}
        {(editor === 'new' || (selected && editor)) && <FormulaBuilder
          key={[selectedId, revision?.number, editor].join(':')} record={selected} revision={revision} readOnly={editor === 'view'}
          busy={busy} onClose={() => setEditor('')}
          onSave={(key, definition) => run(
            () => editor === 'new' ? api.createFormula({ key, definition }) : api.updateFormula(selectedId, { ...revisionBody, definition }),
            'Draft saved.', (row) => { setSelectedId(row._id); setVersionNumber(null); setEditor(''); })} />}
      </>}
    </div>
  );
}
