import React from 'react';
import { TEST_GROUPS as FALLBACK_TEST_GROUPS } from '../../constants';
import {
  testKey,
  categoryForTest,
  patientName,
  date,
  numberFrom,
  sortTestsByCatalogueOrder,
} from '../../utils/helpers';
import './ReportDocument.css';

// Rows per printed page - same as the existing Sangam report.
const PAGE_SIZE = 7;

// HIGH / LOW flag for a result value against its reference range.
const statusFor = (value, range) => {
  const text = String(value ?? '').trim().replace(',', '.');
  const match = text.match(/^-?\d+(?:\.\d+)?/);
  if (!match) return '';
  const observed = Number(match[0]);
  const numeric = '(-?\\d+(?:\\.\\d+)?)';
  const rangeText = String(range || '');
  const interval = new RegExp(`${numeric}\\s*(?:-|–|to)\\s*${numeric}`, 'i').exec(rangeText);
  if (interval) {
    return observed < Number(interval[1])
      ? 'low'
      : observed > Number(interval[2])
      ? 'high'
      : '';
  }
  const upper = new RegExp(
    `(?:<|less than|below|up to|<=|≤)\\s*${numeric}`,
    'i'
  ).exec(rangeText);
  if (upper && observed > Number(upper[1])) return 'high';
  const lower = new RegExp(
    `(?:>|more than|above|at least|>=|≥)\\s*${numeric}`,
    'i'
  ).exec(rangeText);
  return lower && observed < Number(lower[1]) ? 'low' : '';
};

const resultClass = (test) => {
  if (test.alertable === false || numberFrom(test.value) === null) {
    return 'sangam-result-normal';
  }
  const status = statusFor(test.value, test.range);
  if (!status) return 'sangam-result-normal';
  return `sangam-result-abnormal sangam-result-${status}`;
};

export default function ReportDocument({
  report,
  patient,
  testGroups = FALLBACK_TEST_GROUPS,
  labProfile = {},
  withoutLetterhead = false,
  pdfExport = false,
}) {
  if (!report || !patient) return null;

  const rawRows = report.tests || [];
  const groupsList =
    Array.isArray(testGroups) && testGroups.length
      ? testGroups
      : FALLBACK_TEST_GROUPS;

  // Preserve a custom saved sequence if present; otherwise follow catalogue order.
  const effectiveRows = report.hasCustomItemOrder
    ? [...rawRows].sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
    : report.status !== 'Final'
    ? sortTestsByCatalogueOrder(rawRows, groupsList)
    : rawRows;

  const getDepartment = (test) => {
    const cat = String(test.category || '').trim();
    if (cat && cat.toLowerCase() !== 'general') return cat;
    const matchedGroup = groupsList.find((g) =>
      (g.catalogTests || g.tests || []).some((t) => {
        const tName =
          typeof t === 'string' ? t : t?.name || t?.investigation || '';
        return testKey(tName) === testKey(test.name);
      })
    );
    if (matchedGroup) return matchedGroup.name;
    const fallback = categoryForTest(test.name, groupsList);
    if (fallback && fallback.toLowerCase() !== 'general') return fallback;
    return 'Clinical Pathology';
  };

  // Consecutive rows of one department form a section; a section is split in
  // pages of PAGE_SIZE rows ("· CONTINUED" on every page after the first).
  const sections = [];
  effectiveRows.forEach((test) => {
    const department = getDepartment(test);
    const last = sections[sections.length - 1];
    if (last && last.department === department) last.tests.push(test);
    else sections.push({ department, tests: [test] });
  });

  const pages = [];
  sections.forEach(({ department, tests }) => {
    for (let i = 0; i < tests.length; i += PAGE_SIZE) {
      pages.push({
        rows: tests.slice(i, i + PAGE_SIZE),
        title:
          `${department}`.toUpperCase() + (i > 0 ? ' · CONTINUED' : ''),
        groupEnd: i + PAGE_SIZE >= tests.length,
      });
    }
  });
  if (!pages.length) {
    pages.push({ rows: [], title: 'CLINICAL PATHOLOGY', groupEnd: true });
  }

  const signatory =
    labProfile.authorisedSignatory || 'Dr. Abha Mishra, MBBS, MD, PATH';
  const [signatoryName, ...signatoryRest] = signatory.split(',');
  const signatoryQualification = signatoryRest.join(',').trim() || 'MBBS, MD, PATH';
  const ageLine = `${patient.age || ''} ${(patient.ageUnit || 'years').toLowerCase()}`.trim();
  const gender = String(patient.gender || '').toUpperCase();
  const sample = report.sampleType || patient.sampleType || 'Blood';

  return (
    <div
      id="rkPrintArea"
      className={`report-stack sangam-document ${
        withoutLetterhead ? 'without-letterhead' : ''
      } ${pdfExport ? 'pdf-export' : ''}`}
    >
      {pages.map((page, index) => {
        const final = index === pages.length - 1;
        const classes = [
          'rk-report-paper',
          'rk-supplied',
          'rk-group-page',
          page.groupEnd ? 'rk-group-final' : '',
          withoutLetterhead ? 'rk-without-letterhead' : '',
          index > 0 ? 'rk-report-continuation' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <article key={index} className={classes} data-rk-paginated="true">
            {!withoutLetterhead && (
              <img
                className="rk-print-stationery"
                src={`${import.meta.env.BASE_URL}report.jpeg`}
                alt=""
                aria-hidden="true"
              />
            )}
            <section className="rk-patient-box">
              <div>
                <p>
                  <strong>Patient ID</strong>: {patient.id}
                </p>
                <p>
                  <strong>Patient Name</strong>: {patientName(patient)}
                </p>
                <p>
                  <strong>Referred By</strong>: {patient.reference || 'Self'}
                </p>
                <p>
                  <strong>Collected By</strong>: {report.collectedBy || 'Self'}
                </p>
              </div>
              <div>
                <p>
                  <strong>Date of Collection</strong>:{' '}
                  {report.collectedOn || report.createdOn || date()}
                </p>
                <p>
                  <strong>Age / Gender</strong>: {ageLine} &nbsp; / &nbsp;
                  {gender}
                </p>
                <p>
                  <strong>Date of Printed</strong>: {date()}
                </p>
              </div>
            </section>
            <table className="rk-supplied-table">
              <thead>
                <tr>
                  <th>Test Description</th>
                  <th>Observe Value</th>
                  <th>Units</th>
                  <th>Biological Reference Range</th>
                </tr>
              </thead>
              <tbody>
                <tr className="rk-department-row">
                  <td colSpan="4">
                    <div className="rk-department">{page.title}</div>
                  </td>
                </tr>
                {page.rows.map((test) => (
                  <tr key={test.id || test.name}>
                    <td>
                      <b className="test-name">
                        {String(test.name || '').toUpperCase()}
                      </b>
                      <br />
                      <span className="rk-method">
                        {test.method || 'Method / As per laboratory protocol'}
                      </span>
                    </td>
                    <td className={resultClass(test)}>
                      {test.value || '—'}
                    </td>
                    <td>{test.unit}</td>
                    <td>{test.range}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {final && report.interpretation ? (
              <p className="sangam-interpretation">{report.interpretation}</p>
            ) : null}
            <footer className="sangam-page-signatures">
              <div className="sangam-incharge-signature">
                <span
                  className="sangam-signature-line"
                  aria-label="Pathology in-charge signature"
                />
                <b>Pathology Incharge</b>
                <span>Signature</span>
              </div>
              <div className="sangam-page-number">
                Page {index + 1} of {pages.length}
              </div>
              <div className="sangam-doctor-signature">
                <span className="sangam-authorised-label">
                  Authorised pathologist signature
                </span>
                <img
                  src={`${import.meta.env.BASE_URL}doctor-signature-transparent.png`}
                  alt={`${signatoryName} signature`}
                />
                <b>Pathologist</b>
                <strong>{signatoryName}</strong>
                <span>{signatoryQualification}</span>
                <small>Computer-generated report · Authorised signatory</small>
              </div>
            </footer>
            {page.groupEnd && <div className="rk-end">End of Report</div>}
          </article>
        );
      })}
    </div>
  );
}
