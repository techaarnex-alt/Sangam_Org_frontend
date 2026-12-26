import React, { useState } from 'react';
import { LuArrowLeft, LuSearch, LuX } from 'react-icons/lu';
import { useApp } from '../../context/AppContext';
import { patientName } from '../../utils/helpers';
import ReportList from '../reports/ReportList';
import ResultForm from './ResultForm';
import './ResultEntry.css';

export default function ResultEntry() {
  const { data, finalise } = useApp();
  const [search, setSearch] = useState('');
  const [selectedReportId, setSelectedReportId] = useState(null);

  const patientsById = new Map(data.patients.map((patient) => [patient.id, patient]));
  const pendingReports = data.reports
    .filter((report) => report.status === 'Draft' || report.status === 'Pending')
    .map((report) => {
      const patient = patientsById.get(report.patientId);
      return { report, patient, name: patientName(patient) };
    });
  const selected = pendingReports.find(({ report }) => report.id === selectedReportId);
  const query = search.trim().toLowerCase();
  const visibleReports = pendingReports.filter(({ report, patient, name }) =>
    [name, report.number, patient?.patientNumber || report.patientId, patient?.mobile]
      .some((value) => String(value ?? '').toLowerCase().includes(query))
  );

  return (
    <div className="page-container result-entry-container">
      <header className="page-head">
        <div>
          <span className="eyebrow">RESULT ENTRY</span>
        </div>
      </header>

      {selected ? (
        <>
          <button type="button" className="secondary result-entry-back" aria-label="Back to pending results" onClick={() => setSelectedReportId(null)}>
            <LuArrowLeft aria-hidden="true" />
            Pending Results
          </button>
          <ResultForm
            key={selected.report.id}
            report={selected.report}
            patient={selected.patient}
            onFinalise={finalise}
          />
        </>
      ) : (
        <section className="panel result-queue">
          <div className="result-queue-header">
            <h2>Pending results <span className="result-queue-count">{query ? `${visibleReports.length} / ${pendingReports.length}` : pendingReports.length}</span></h2>
            <div className="result-queue-search">
              <LuSearch aria-hidden="true" />
              <input
                type="search"
                aria-label="Search pending results"
                placeholder="Patient name, ID, mobile or report number"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && <button type="button" className="secondary result-queue-clear" aria-label="Clear search" onClick={() => setSearch('')}>
                <LuX aria-hidden="true" />
              </button>}
            </div>
          </div>
          <ReportList
            showSerialNumber
            reports={visibleReports.map(({ report }) => report)}
            patients={data.patients}
            onResults={(report) => setSelectedReportId(report.id)}
            emptyMessage={pendingReports.length ? 'No pending reports match your search.' : 'No reports waiting for results.'}
          />
        </section>
      )}
    </div>
  );
}
