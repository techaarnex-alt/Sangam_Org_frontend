import React, { useEffect, useMemo, useState } from 'react';
import { FiRefreshCw, FiChevronLeft, FiChevronRight, FiPrinter, FiSearch, FiCreditCard, FiSmartphone, FiPocket, FiGlobe, FiFileText, FiList } from 'react-icons/fi';
import { api } from '../../api';
import { FiDownload, FiCalendar } from 'react-icons/fi';
import { lastDay, downloadStatement } from './statement';
import { useApp } from '../../context/AppContext';
import './BusinessReport.css';

const zone = { timeZone: 'Asia/Kolkata' };
const today = () => new Date().toLocaleDateString('sv-SE', zone);
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format;
const stamp = new Intl.DateTimeFormat('en-GB', { ...zone, dateStyle: 'short', timeStyle: 'short' }).format;
const methods = { Cash: FiPocket, Card: FiCreditCard, UPI: FiSmartphone, 'Net Banking': FiGlobe, Other: FiList };
const sum = rows => rows.reduce((total, row) => total + Math.round(row.amount * 100), 0) / 100;

export default function BusinessReport({ loadingFallback }) {
  const { setView } = useApp();
  const [date, setDate] = useState(today);
  const [cumulative, setCumulative] = useState(false);
  const [range, setRange] = useState(null);
  const [draft, setDraft] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const limit = lastDay(draft?.from, today());
  const invalid = draft && (!draft.from || !draft.to || draft.from > draft.to || draft.to > limit);
  const changed = draft && (draft.from !== range?.from || draft.to !== range?.to);
  const [bills, setBills] = useState(false);
  const [search, setSearch] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const [pendingStep, setPendingStep] = useState(0);
  const key = [date, cumulative, refresh, range?.from, range?.to].join('/');
  const data = result?.key === key ? result : null;
  const ready = !!data?.payments;

  useEffect(() => {
    let active = true;
    const params = range || { date, cumulative };
    api.getBusiness(params).then(
      response => { if (active) setResult({ ...response, key }); },
      error => { if (active) setResult({ key, error: error.message || 'Unable to load business report' }); }
    ).finally(() => {
      if (active) setPendingStep(0);
    });
    return () => { active = false; };
  }, [date, cumulative, key, range]);

  function step(days) {
    setPendingStep(days);
    const next = new Date(date);
    next.setUTCDate(next.getUTCDate() + days);
    setDate(next.toISOString().slice(0, 10));
  }

  const payments = useMemo(() => data?.payments || [], [data]);
  const split = useMemo(() => {
    const totals = new Map();
    for (const { method, amount } of payments) {
      totals.set(method, (totals.get(method) || 0) + Math.round(amount * 100));
    }
    return totals;
  }, [payments]);
  const total = useMemo(() => sum(payments), [payments]);
  const transactions = useMemo(() => (bills ? data?.bills || [] : payments).map(item => ({
    id: item._id,
    number: item.reportId?.reportNumber || '—',
    patient: item.reportId?.patientSnapshot?.name || '—',
    doctor: item.reportId?.doctorSnapshot?.name || '—',
    time: stamp(new Date(item.paidAt || item.createdAt)),
    amount: bills ? Math.max(0, item.total - item.discount) : item.amount,
    detail: bills ? item.invoiceNumber : item.method || 'Unknown',
    status: bills ? item.status : 'Received',
  })), [bills, data, payments]);
  const query = search.trim().toLowerCase();
  const rows = useMemo(() => query ? transactions.filter(row =>
    Object.values(row).join(' ').toLowerCase().includes(query)
  ) : transactions, [transactions, query]);
  const formatDate = value => value.split('-').reverse().join('/');
  const label = range ? formatDate(range.from) + ' – ' + formatDate(range.to) : formatDate(date);
  const income = ready ? money(total) : '—';
  const isToday = date === today();

  async function handleDownload() {
    if (downloading || !ready || changed || !range) return;
    setDownloading(true);
    try {
      // Paint the spinner before generating the CSV on the main thread.
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      downloadStatement({ ...range, payments, split, total, stamp });
    } catch {
      window.alert('Could not prepare the statement. Please try again.');
    } finally {
      // Keep feedback visible even for small statements.
      setTimeout(() => setDownloading(false), 400);
    }
  }

  if (result === null) return loadingFallback;

  return <div id="business-report" className="page-container daily">
    <header>
      <div><small>Business report</small><h1>{draft ? 'Business statement' : 'Daily business'}</h1></div>
      <button title="Refresh report" onClick={() => setRefresh(n => n + 1)}><FiRefreshCw/> Refresh</button>
      <button onClick={() => { window.history.pushState({}, '', '/doctors'); setView('doctors'); }}>Doctor IP</button>
      <button aria-label="Print report" disabled={!ready} onClick={() => window.print()}><FiPrinter/></button>
    </header>
    {draft ? <form className="db-range" onSubmit={event => {
      event.preventDefault();
      if (invalid) return;
      setSearch('');
      setRange(draft);
      setRefresh(n => n + 1);
    }}>
      <label>From<input type="date" required max={today()} value={draft.from}
        onChange={e => setDraft({ ...draft, from: e.target.value })}/></label>
      <label>To<input type="date" required min={draft.from} max={limit} value={draft.to}
        onChange={e => setDraft({ ...draft, to: e.target.value })}/></label>
      <button type="submit" disabled={invalid || (range && !data)}>
        {range && !data ? <><span className="db-spinner"/> Loading…</> : 'Apply range'}
      </button>
      <button type="button" className="db-download" aria-busy={downloading}
        disabled={downloading || !ready || !!changed || !range} onClick={handleDownload}>
        {downloading ? <><span className="db-spinner" aria-hidden="true"/> Preparing CSV…</>
          : <><FiDownload/> Download statement</>}
      </button>
      <button type="button" onClick={() => { setDraft(null); setRange(null); }}>Daily view</button>
      <small role="status">{invalid ? 'Select valid dates in order, up to 3 months ending no later than today.'
        : changed ? 'Select up to 3 months and apply the range to update the report below.'
        : 'CSV includes all payments in this period, regardless of search or tab.'}</small>
    </form> : <div className="db-date">
      <button aria-label="Previous day" aria-busy={pendingStep === -1}
        disabled={!!pendingStep} onClick={() => step(-1)}>
        {pendingStep === -1 ? <span className="db-spinner" aria-hidden="true"/> : <FiChevronLeft/>}
      </button>
      <input type="date" aria-label="Business date" max={today()} value={date}
        onChange={({ target }) => { if (target.value && target.validity.valid) setDate(target.value); }}/>
      <button aria-label="Next day" aria-busy={pendingStep === 1}
        disabled={isToday || !!pendingStep} onClick={() => step(1)}>
        {pendingStep === 1 ? <span className="db-spinner" aria-hidden="true"/> : <FiChevronRight/>}
      </button>
      <button onClick={() => setDate(today())}>Today</button>
      <button disabled={!!pendingStep} onClick={() => setDraft({ from: date, to: date })}><FiCalendar/> Date range</button>
      <label><input type="checkbox" checked={cumulative} onChange={e => setCumulative(e.target.checked)}/> Include earlier dates</label>
    </div>}
    <section className="db-summary">
      <div className="db-totals">
        <div>Total income<b>{income}</b></div>
        <div>Collection charge<b>—</b></div>
        <div>Expenses<b>—</b></div>
        <div>Net income<b title="Charges and expenses are unavailable">—</b></div>
        <div><strong>{range ? 'Statement period' : cumulative ? 'Through' : isToday ? 'Today' : 'Selected day'}</strong>{label}</div>
      </div>
      <div className="db-split">
        <strong>Total income split</strong>
        {Object.entries(methods).map(([name, Icon]) => <div key={name}>
          <span><Icon/></span> {name}<b>{ready ? money((split.get(name) || 0) / 100) : '—'}</b>
          <progress aria-label={name + ' share'} value={split.get(name) || 0} max={Math.round(total * 100) || 1}/>
        </div>)}
      </div>
    </section>
    <section className="db-ledger" aria-label="Transactions">
    <div className="db-tabs">
      <button aria-pressed={!bills} onClick={() => setBills(false)}><FiList/> Payments <span>{ready ? payments.length : '—'}</span></button>
      <button aria-pressed={bills} onClick={() => setBills(true)}><FiFileText/> Bills <span>{ready ? data.bills.length : '—'}</span></button>
    </div>
    <div className="db-filter">
      <label><FiSearch/><input type="search" aria-label="Search transactions" placeholder="Search transactions" value={search} onChange={e => setSearch(e.target.value)}/></label>
      {bills ? 'Bills issued' : 'Collected payments'} {range ? 'from' : cumulative ? 'through' : 'on'} {label}
    </div>
    <div className="db-grid">
      <table>
        <thead><tr>{['Report no.', 'Patient name', 'Referred by', 'Date (IST)', 'Amount', bills ? 'Invoice no.' : 'Method', 'Status'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => <tr key={r.id}>
            <td>{r.number}</td><td>{r.patient}</td><td>{r.doctor}</td><td>{r.time}</td>
            <td>{money(r.amount)}</td><td>{r.detail}</td><td><span className="db-status" data-status={r.status}>{r.status}</span></td>
          </tr>)}
          {!rows.length && <tr><td colSpan={7} className="db-empty">
            {data?.error || (!ready ? 'Loading…' : search ? 'No matching transactions.' : bills ? 'No bills issued.' : 'No payments collected.')}
          </td></tr>}
        </tbody>
        {ready && <tfoot><tr><td colSpan={4}>{search.trim() ? 'Filtered total' : bills ? 'Total billed' : 'Total income'}</td>
          <td>{money(sum(rows))}</td><td colSpan={2}/></tr></tfoot>}
      </table>
    </div>
    </section>
  </div>;
}
