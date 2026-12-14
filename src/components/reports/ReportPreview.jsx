import React, { useEffect, useRef, useState } from 'react';
import { Oval } from 'react-loader-spinner';
import { useApp } from '../../context/AppContext';
import { api } from '../../api';
import ReportDocument from './ReportDocument';
import './Reports.css';

function ReportPreviewLoading({ label }) {
  return (
    <div className="workspace-loading report-preview-loading" role="status">
      <div aria-hidden="true">
        <Oval height={40} width={40} color="#d9002b" secondaryColor="#f5c4ce" />
      </div>
      <span>{label}</span>
    </div>
  );
}

export default function ReportPreview() {
  const {
    selected,
    selectedPatient,
    labProfile,
    testGroups,
    reportPrintMode,
    reportPrintOption,
    setReportPrintOption,
    setReportPrintMode,
    reportPdfMode,
    isGeneratingReportPdf,
    shareReportPdf,
    setView,
    refreshReportDocument,
  } = useApp();

  const refreshRef = useRef(refreshReportDocument);
  refreshRef.current = refreshReportDocument;
  const reportId = selected?.id;
  const backendId = selected?.backendId;
  const status = selected?.status;
  const [documentState, setDocumentState] = useState(null);
  const [retry, setRetry] = useState(0);
  const [savedLayoutReportId, setSavedLayoutReportId] = useState(null);
  const [latestLayout, setLatestLayout] = useState(null);
  const [layoutRetry, setLayoutRetry] = useState(0);
  const useLatestLayout = status === 'Final' && Boolean(backendId) && savedLayoutReportId !== backendId;
  const latestDesign = latestLayout?.id === backendId ? latestLayout.design : undefined;
  const layoutError = useLatestLayout && latestLayout?.id === backendId ? latestLayout.error : null;
  const design = useLatestLayout ? latestDesign : selected?.reportDesignSnapshot;
  const ready = !backendId || (documentState?.id === backendId && documentState.ready);

  useEffect(() => {
    if (!backendId) return;
    let pending = false;
    let current = true;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        await refreshRef.current({ id: reportId, backendId, status });
        if (current) setDocumentState({ id: backendId, ready: true });
      } catch (error) {
        if (current) setDocumentState((previous) => previous?.id === backendId && previous.ready
          ? previous : { id: backendId, ready: false, error: error.message });
      } finally {
        pending = false;
      }
    }
    refresh();
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sangam-clinical-configuration') : null;
    channel?.addEventListener('message', refresh);
    window.addEventListener('focus', refresh);
    const timer = status === 'Final' ? null : setInterval(refresh, 15000);
    return () => {
      current = false;
      channel?.close();
      window.removeEventListener('focus', refresh);
      clearInterval(timer);
    };
  }, [reportId, backendId, status, retry]);

  useEffect(() => {
    if (!useLatestLayout) return;
    let active = true;
    let pending = false;
    async function refreshLayout() {
      if (pending) return;
      pending = true;
      try {
        const currentDesign = await api.getCurrentReportLayout(backendId);
        if (active) setLatestLayout({ id: backendId, design: currentDesign });
      } catch (error) {
        if (active) setLatestLayout({ id: backendId, error: error.message });
      } finally {
        pending = false;
      }
    }
    refreshLayout();
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sangam-clinical-configuration') : null;
    channel?.addEventListener('message', refreshLayout);
    window.addEventListener('focus', refreshLayout);
    const timer = setInterval(() => { if (!document.hidden) refreshLayout(); }, 15000);
    return () => {
      active = false;
      channel?.close();
      window.removeEventListener('focus', refreshLayout);
      clearInterval(timer);
    };
  }, [backendId, useLatestLayout, layoutRetry]);

  const readyToRender = ready && (!useLatestLayout || Boolean(latestDesign));

  if (!selected || !selectedPatient) {
    return (
      <div className="panel empty" style={{ margin: '20px auto', maxWidth: '600px', textAlign: 'center' }}>
        <p>No report selected for preview.</p>
        <button onClick={() => setView('reports')}>Back to reports</button>
      </div>
    );
  }

  return (
    <div className="page-container preview-container">
      <header className="page-head preview-head">
        <div>
          <span className="eyebrow">REPORT PREVIEW</span>
          <h1>{selected.number}</h1>
          <p>Total fee ₹{Number(selected.fee).toLocaleString('en-IN')}</p>
          <p>{design?.version ? (useLatestLayout ? "Latest approved layout v" : "Saved report layout v") + design.version
            : useLatestLayout ? "Current printer layout" : "Standard report layout"}</p>
        </div>
        <div>
          <button className="secondary" onClick={() => setView('reports')}>
            Back to reports
          </button>
          <div className="report-print-control">
            {status === "Final" && backendId && (
              <select aria-label="Report layout version" value={useLatestLayout ? "latest" : "saved"}
                disabled={isGeneratingReportPdf || Boolean(reportPrintMode)} onChange={(event) => {
                  setLatestLayout(null);
                  setSavedLayoutReportId(event.target.value === "saved" ? backendId : null);
                }}>
                <option value="latest">Latest approved printer layout</option>
                <option value="saved">Saved report layout</option>
              </select>
            )}
            <select
              aria-label="Letterhead print option"
              value={reportPrintOption}
              onChange={(event) => setReportPrintOption(event.target.value)}
            >
              <option value="with">With letterhead</option>
              <option value="without">Without letterhead</option>
            </select>
            <button disabled={!readyToRender || isGeneratingReportPdf} onClick={() => setReportPrintMode(reportPrintOption)}>
              Print report
            </button>
            <button
              className="secondary"
              type="button"
              disabled={!readyToRender || isGeneratingReportPdf}
              onClick={shareReportPdf}
            >
              {isGeneratingReportPdf ? 'Generating PDF…' : 'Share PDF'}
            </button>
          </div>
        </div>
      </header>

      {!ready && (documentState?.id === backendId && documentState.error ? (
        <p role="alert">{documentState.error} <button type="button" className="secondary" onClick={() => setRetry(retry + 1)}>Retry</button></p>
      ) : <ReportPreviewLoading label="Loading report…" />)}
      {ready && useLatestLayout && !latestDesign && (layoutError ? (
        <p role="alert">{layoutError} <button type="button" className="secondary" onClick={() => {
          setLatestLayout(null);
          setLayoutRetry((value) => value + 1);
        }}>Retry layout</button></p>
      ) : <ReportPreviewLoading label="Loading latest approved layout…" />)}
      {readyToRender && <ReportDocument
        report={useLatestLayout ? { ...selected, reportDesignSnapshot: latestDesign } : selected}
        patient={selectedPatient}
        labProfile={labProfile}
        testGroups={testGroups}
        withoutLetterhead={
          (reportPdfMode ?? reportPrintMode ?? reportPrintOption) === 'without'
        }
        pdfExport={reportPdfMode !== null}
        hideRowLines={useLatestLayout}
        useLatestLayout={useLatestLayout}
      />}
    </div>
  );
}
