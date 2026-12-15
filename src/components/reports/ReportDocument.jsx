import { abnormalPresentation } from "../../utils/abnormalPresentation";
import React from "react";
import {
  testKey,
  categoryForTest,
  patientName,
  numberFrom,
  sortTestsByCatalogueOrder,
} from "../../utils/helpers";
import {
  paginateReport,
  resolveApprovedLayout,
} from "../../utils/reportLayout";
import "./ReportDocument.css";
import "./ReportTypography.css";
import ReportBarcode from "./ReportBarcode";

function reportAsset(value, fallback) {
  const asset = value || fallback;
  return asset.startsWith("/") && !asset.startsWith("//")
    ? import.meta.env.BASE_URL + asset.slice(1)
    : asset;
}

function ReportLetterhead({ asset }) {
  const original = reportAsset(undefined, "/report.jpeg");
  return (
    <img
      className="rk-print-stationery"
      src={reportAsset(asset, "/report.jpeg")}
      onError={(event) => {
        const image = event.currentTarget;
        if (image.getAttribute("src") !== original) image.src = original;
      }}
      alt=""
      aria-hidden="true"
    />
  );
}

function titleCaseName(value) {
  return value
    .toLocaleLowerCase()
    .replace(
      /(^|[^\p{L}])(\p{L})/gu,
      (_, gap, letter) => gap + letter.toLocaleUpperCase(),
    );
}

function departmentTitles(page, getDepartment, getService) {
  const titles = new Set();
  for (const row of page.rows) {
    const service = getService(row);
    const name =
      service?.name ||
      row.parentPanelName ||
      (page.rows.length === 1 ? row.name : "");
    if (name) titles.add(`${getDepartment(row)} : ${name}`);
  }
  if (!titles.size) return [page.title];
  const suffix = page.title.endsWith("· CONTINUED") ? " · CONTINUED" : "";
  return [...titles].map((title) => title + suffix);
}

function formatReportedOn({ reportedOn, finalisedAt, status }) {
  const date = String(reportedOn ?? "").trim();
  const time = date.match(/^(.*?)\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (time) {
    const [, day, hour, minute, period] = time;
    if (+hour > 23 || +minute > 59) return date;
    const suffix = period?.toUpperCase() || (+hour >= 12 ? "PM" : "AM");
    return `${day} ${String(+hour % 12 || 12).padStart(2, "0")}:${minute} ${suffix}`;
  }
  if (status !== "Final" || !finalisedAt) return date;
  const stamp = new Date(finalisedAt);
  if (Number.isNaN(stamp.getTime())) return date;
  const timeZone = "Asia/Kolkata";
  const day = stamp.toLocaleDateString("en-GB", { timeZone });
  const clock = stamp.toLocaleTimeString("en-US", {
    timeZone, hour: "2-digit", minute: "2-digit", hour12: true,
  }).replace(/\s+/g, " ");
  // Avoid pairing a manually selected reporting date with another day's time.
  if (date && date !== day) return `${date} (finalised ${day} ${clock})`;
  return `${day} ${clock}`;
}

function PatientField({ label, value, name = false }) {
  const text = String(value ?? "");
  const content = name
    ? titleCaseName(text)
    : text.split(/(\d+)/).map((part, index) =>
        index % 2 ? (
          <span className="rk-patient-digits" key={index}>
            {part}
          </span>
        ) : (
          part
        ),
      );
  return (
    <p>
      <strong>{label}</strong>
      <span className="rk-patient-separator" aria-hidden="true">
        :
      </span>
      <span className={name ? "rk-patient-name" : "rk-patient-value"}>
        {content}
      </span>
    </p>
  );
}

// HIGH / LOW flag for a result value against its reference range.
const statusFor = (value, range) => {
  const text = String(value ?? "")
    .trim()
    .replace(",", ".");
  const match = text.match(/^-?\d+(?:\.\d+)?/);
  if (!match) return "";
  const observed = Number(match[0]);
  const numeric = "(-?\\d+(?:\\.\\d+)?)";
  const rangeText = String(range || "");
  const interval = new RegExp(
    `${numeric}\\s*(?:-|–|to)\\s*${numeric}`,
    "i",
  ).exec(rangeText);
  if (interval) {
    return observed < Number(interval[1])
      ? "low"
      : observed > Number(interval[2])
        ? "high"
        : "";
  }
  const upper = new RegExp(
    `(?:<|less than|below|up to|<=|≤)\\s*${numeric}`,
    "i",
  ).exec(rangeText);
  if (upper && observed > Number(upper[1])) return "high";
  const lower = new RegExp(
    `(?:>|more than|above|at least|>=|≥)\\s*${numeric}`,
    "i",
  ).exec(rangeText);
  return lower && observed < Number(lower[1]) ? "low" : "";
};

const resultClass = (test) => {
  if (test.resultFlag != null) return "sangam-result-normal";
  if (test.alertable === false || numberFrom(test.value) === null) {
    return "sangam-result-normal";
  }
  const status = statusFor(test.value, test.range);
  if (!status) return "sangam-result-normal";
  return `sangam-result-abnormal sangam-result-${status}`;
};

function ReportResultValue({ test, final, showFinalFlags }) {
  const presentation =
    final && showFinalFlags === false
      ? null
      : abnormalPresentation(
          test.resultFlag,
          test.abnormalSettings,
          final ? "showFinal" : "showPreview",
        );
  const value = test.value === "" || test.value == null ? "?" : test.value;
  const selectedLabel =
    test.resultConfig?.control === "select"
      ? test.resultConfig.options?.find((option) => option.value === value)
          ?.label
      : null;
  const positive = [value, selectedLabel].some(
    (text) => String(text).trim().toLowerCase() === "positive",
  );
  return (
    <span className="rk-result-text">
      {presentation?.before && (
        <span className="rk-result-flag">{presentation.label}</span>
      )}
      <span
        className="rk-observed-value"
        style={positive ? { fontWeight: 700 } : undefined}
      >
        {value}
      </span>
      {presentation && !presentation.before && (
        <span className="rk-result-flag">{presentation.label}</span>
      )}
    </span>
  );
}

export default function ReportDocument({
  report,
  patient: registeredPatient,
  testGroups = [],
  labProfile = {},
  withoutLetterhead = false,
  pdfExport = false,
  hideRowLines = false,
  useLatestLayout = false,
}) {
  if (!report || !registeredPatient) return null;
  const patient = { ...registeredPatient, ...report.patientSnapshot };

  const allRows = report.tests || [];
  const included = report.finalResultIds && new Set(report.finalResultIds);
  const rawRows = report.status === "Final"
    ? allRows.filter(row => String(row.value ?? "").trim() &&
        (!included || included.has(String(row.reportItemId))))
    : allRows;
  const groupsList =
    Array.isArray(testGroups) && testGroups.length ? testGroups : [];

  // Preserve a custom saved sequence if present; otherwise follow catalogue order.
  const effectiveRows = report.hasCustomItemOrder
    ? [...rawRows].sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
    : report.status !== "Final"
      ? sortTestsByCatalogueOrder(rawRows, groupsList)
      : rawRows;

  const services = report.bookedServices || [];
  const getService = (test) =>
    (test.bookedServiceId &&
      services.find((s) => s.serviceId === test.bookedServiceId)) ||
    (test.bookableTestId &&
      services.find((s) => s.bookableTestId === test.bookableTestId));

  const getDepartment = (test) => {
    const category = getService(test)?.categoryName;
    if (category) return category;
    const cat = String(test.category || "").trim();
    if (cat && cat.toLowerCase() !== "general") return cat;
    const matchedGroup = groupsList.find((g) =>
      (g.catalogTests || g.tests || []).some((t) => {
        const tName =
          typeof t === "string" ? t : t?.name || t?.investigation || "";
        return testKey(tName) === testKey(test.name);
      }),
    );
    if (matchedGroup) return matchedGroup.name;
    const fallback = categoryForTest(test.name, groupsList);
    if (fallback && fallback.toLowerCase() !== "general") return fallback;
    return "Clinical Pathology";
  };

  const design = report.reportDesignSnapshot;
  const assets = design?.assets;
  const layout = useLatestLayout
    ? resolveApprovedLayout(design, withoutLetterhead)
    : design?.modes?.[withoutLetterhead ? "without" : "with"];
  const pages = paginateReport(
    effectiveRows,
    getDepartment,
    design,
    layout,
    report.interpretation,
  );
  const layoutStyle = layout && {
    "--report-top": layout.top + "mm",
    "--report-side": layout.side + "mm",
    "--report-offset-x": layout.x + "mm",
    "--report-offset-y": layout.y + "mm",
    "--report-row-padding": layout.rowPadding + "mm",
    "--report-name-width": layout.nameWidth + "%",
  };

  const signatoryName = "Dr. Abha Mishra";
  const signatoryQualification = "MBBS, MD, PATH";
  const configuredSignatory =
    assets?.authorisedSignatory || labProfile.authorisedSignatory || "";
  const configuredName = configuredSignatory.split(/,|\r?\n/, 1)[0].trim();
  const signatureAsset = /^(?:Dr\.?\s+)?Abha\s+Mishra$/i.test(configuredName)
    ? assets?.signatureAssetUrl
    : undefined;
  const ageUnit = String(patient.ageUnit || "Years");
  const ageLine =
    patient.age == null
      ? ""
      : `${patient.age} ${ageUnit.charAt(0).toUpperCase() + ageUnit.slice(1).toLowerCase()}`;
  const gender = String(patient.gender ?? "").toUpperCase();
  const sample = report.sampleType || patient.sampleType || "Blood";

  return (
    <div
      id="rkPrintArea"
      style={layoutStyle}
      className={`report-stack sangam-document ${
        withoutLetterhead ? "without-letterhead" : ""
      } ${pdfExport ? "pdf-export" : ""} ${hideRowLines ? "rk-hide-row-lines" : ""}`}
    >
      {pages.map((page, index) => {
        const classes = [
          "rk-report-paper",
          "rk-supplied",
          "rk-group-page",
          page.groupEnd ? "rk-group-final" : "",
          withoutLetterhead ? "rk-without-letterhead" : "",
          index > 0 ? "rk-report-continuation" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const pageStyle = {
          "--report-row-padding":
            page.rowPadding == null ? undefined : page.rowPadding + "mm",
        };
        return (
          <article
            key={index}
            className={classes}
            style={pageStyle}
            data-rk-paginated="true"
          >
            {!withoutLetterhead && (
              <ReportLetterhead asset={assets?.letterheadAssetUrl} />
            )}
            {layout?.showWatermark !== false && assets?.watermarkAssetUrl && (
              <img
                className="rk-custom-watermark"
                src={reportAsset(assets.watermarkAssetUrl, "")}
                alt=""
                aria-hidden="true"
              />
            )}
            {layout?.showLogo && (
              <img
                className="rk-custom-logo"
                src={reportAsset(assets?.logoAssetUrl, "/sangam-logo.jpg")}
                alt=""
              />
            )}
            <section className="rk-patient-box">
              <div>
                <PatientField
                  label="Patient ID"
                  value={
                    patient.patientNumber || patient.id || report.patientId
                  }
                />
                <PatientField
                  label="Patient Name"
                  value={patientName(patient).trim()}
                  name
                />
                <PatientField label="Mobile No" value={patient.mobile} />
                <PatientField
                  label="Age / Gender"
                  value={[ageLine, gender].filter(Boolean).join(" / ")}
                />
                <PatientField
                  label="Referred By"
                  value={patient.reference || "Self"}
                />
              </div>
              <div>
                <PatientField
                  label="Report No."
                  value={report.number || report.reportNumber}
                />
                <PatientField label="Reported On" value={formatReportedOn(report)} />
                <PatientField label="Sample Type" value={sample} />
                <PatientField label="Address" value={patient.address} />
                <ReportBarcode number={report.number || report.reportNumber} />
              </div>
            </section>
            <div className="rk-report-title">
              <h2>Laboratory Examination Report</h2>
              {/* {report.collectedOn && (
                <span>Collected on {report.collectedOn}</span>
              )} */}
              <span>
                {report.status === "Final"
                  ? (report.isPartial ? "Partial Laboratory Result" : "Verified Laboratory Result")
                  : "Draft Laboratory Result"}
              </span>
            </div>
            {(page.rows.length > 0 || !page.interpretation) && (
              <table className="rk-supplied-table">
                <thead>
                  <tr className="rk-department-row">
                    <td colSpan="4">
                      <div className="rk-department">
                        {departmentTitles(page, getDepartment, getService).map(
                          (title) => (
                            <div key={title}>{title}</div>
                          ),
                        )}
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <th>Test Description</th>
                    <th>Value</th>
                    <th>Units</th>
                    <th>Biological Reference Range</th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((test) => {
                    const legacyClass = resultClass(test);
                    const abnormal =
                      ["H", "L"].includes(test.resultFlag) ||
                      legacyClass.includes("sangam-result-abnormal");
                    const narrative =
                      ["multiline", "document", "textarea"].includes(
                        test.inputType,
                      ) ||
                      ["textarea", "document"].includes(
                        test.resultConfig?.control,
                      ) ||
                      /[\r\n]/.test(String(test.value ?? ""));
                    const wraps =
                      narrative ||
                      [test.range, test.remark, test.method].some((text) =>
                        /[\r\n]/.test(String(text ?? "")),
                      );
                    const classes = [
                      abnormal && "rk-abnormal-row",
                      wraps && "rk-wrapped-row",
                    ]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <React.Fragment
                        key={test.reportItemId || test.id || test.name}
                      >
                        <tr className={classes}>
                          <td>
                            <span className="test-name">
                              {String(test.name || "").toUpperCase()}
                            </span>
                            {test.method && (
                              <span className="rk-method">{test.method}</span>
                            )}
                            {test.remark && (
                              <span className="rk-method rk-remark">
                                {test.remark}
                              </span>
                            )}
                          </td>
                          <td className={legacyClass}>
                            {!narrative && (
                              <ReportResultValue
                                test={test}
                                final={report.status === "Final"}
                                showFinalFlags={report.showFinalFlags}
                              />
                            )}
                          </td>
                          <td>{test.unit}</td>
                          <td className="rk-reference-range">{test.range}</td>
                        </tr>
                        {narrative && (
                          <tr className="rk-narrative-row">
                            <td colSpan="4">{test.value}</td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            )}
            {page.interpretation ? (
              <section className="sangam-interpretation">
                <strong>Interpretation</strong>
                <p>{page.interpretation}</p>
              </section>
            ) : null}
            <footer className="sangam-page-signatures">
              {layout?.showSignature !== false && (
                <div className="sangam-incharge-signature">
                  <span
                    className="sangam-signature-line"
                    aria-label="Pathology in-charge signature"
                  />
                  <b>Pathology Incharge</b>
                  <span>Signature</span>
                </div>
              )}
              <div className="sangam-page-number">
                Page {index + 1} of {pages.length}
              </div>
              <div className="sangam-doctor-signature">
                {layout?.showSignature !== false && (
                  <img
                    src={reportAsset(
                      signatureAsset,
                      "/doctor-signature-transparent.png",
                    )}
                    alt={`${signatoryName} signature`}
                  />
                )}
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
