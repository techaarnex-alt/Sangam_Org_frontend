import React, { useLayoutEffect, useRef } from 'react';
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

// Fit complete text on a single line without spilling into the next column.
function FitLine({ children, className = '' }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current;
      if (!el || !el.firstElementChild) return;
      const text = el.firstElementChild;
      text.style.transform = 'none';
      const scale = Math.min(1, el.clientWidth / (text.scrollWidth || 1));
      text.style.transform = `scaleX(${scale})`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, [children]);
  return <span ref={box} className={`report-fit-line ${className}`}><span>{children}</span></span>;
}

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
  testGroups = [],
  labProfile = {},
  withoutLetterhead = false,
  pdfExport = false,
}) {
  if (!report || !patient) return null;

  const rawRows = report.tests || [];
  const groupsList =
    Array.isArray(testGroups) && testGroups.length
      ? testGroups
      : [];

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
    for (let i = 0; i < tests.length;) {
      let end = i;
      let used = 0;
      while (end < tests.length && end - i < PAGE_SIZE) {
        const test = tests[end];
        const lines = Math.max(1, Math.ceil(String(test.name || '').length / 32), Math.ceil(String(test.range || '').length / 40));
        if (end > i && used + lines > PAGE_SIZE) break;
        used += lines;
        end += 1;
      }
      pages.push({
        rows: tests.slice(i, end),
        title:
          `${department}`.toUpperCase() + (i > 0 ? ' · CONTINUED' : ''),
        groupEnd: end >= tests.length,
      });
      i = end;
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
                  <strong>Patient ID</strong><FitLine>: {patient.id}</FitLine>
                </p>
                <p>
                  <strong>Patient Name</strong><FitLine>: {patientName(patient)}</FitLine>
                </p>
                <p>
                  <strong>Referred By</strong><FitLine>: {patient.reference || 'Self'}</FitLine>
                </p>
                <p>
                  <strong>Collected By</strong><FitLine>: {report.collectedBy || 'Self'}</FitLine>
                </p>
              </div>
              <div>
                <p>
                  <strong>Date of Collection</strong><FitLine>: {report.collectedOn || report.createdOn || date()}</FitLine>
                </p>
                <p>
                  <strong>Age / Gender</strong><FitLine>: {ageLine} / {gender}</FitLine>
                </p>
                <p>
                  <strong>Date of Printed</strong><FitLine>: {date()}</FitLine>
                </p>
              </div>
            </section>
            <table className="rk-supplied-table">
              <thead>
                <tr>
                  <th><FitLine>Test Description</FitLine></th>
                  <th><FitLine>Observe Value</FitLine></th>
                  <th><FitLine>Units</FitLine></th>
                  <th><FitLine>Biological Reference Range</FitLine></th>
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
                      <FitLine className="test-name">
                        {String(test.name || '').toUpperCase()}
                      </FitLine>
                    </td>
                    <td className={resultClass(test)}>
                      <FitLine>{test.value || '—'}</FitLine>
                    </td>
                    <td><FitLine>{test.unit}</FitLine></td>
                    <td><FitLine>{test.range}</FitLine></td>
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
              </div>
            </footer>
            {page.groupEnd && <div className="rk-end">End of Report</div>}
          </article>
        );
      })}
    </div>
  );
}
