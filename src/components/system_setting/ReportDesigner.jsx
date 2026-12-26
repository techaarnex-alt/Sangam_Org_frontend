import React, { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { publishClinicalConfigurationChange } from "../../utils/abnormalPresentation";
import { defaultReportLayout } from "../../utils/reportLayout";
import {
  buildTestDesignSettingsWithTemplates,
  createBlankInterpretationTemplate,
  extractTemplatesFromSettings,
} from "../../utils/interpretationTemplates";
import RichTextEditor from "../common/RichTextEditor";
import ReportDocument from "../reports/ReportDocument";
import "./ReportDesigner.css";

const fields = [
  ["top", "Top margin (mm)", 35, 75],
  ["side", "Side margins (mm)", 8, 22],
  ["x", "Horizontal calibration (mm)", -8, 8, 0.1],
  ["y", "Vertical calibration (mm)", -8, 8, 0.1],
  ["rows", "Maximum rows per page", 3, 20],
  ["fontSize", "Table font size (px)", 10, 16],
  ["rowPadding", "Vertical row padding (mm)", 1, 4, 0.1],
  ["nameWidth", "Test name column (%)", 28, 50],
];
const sample = {
  status: "Draft",
  number: "PREVIEW",
  interpretation: "Sample interpretation for checking the report layout.",
  tests: [
    "Sample parameter",
    "A longer sample parameter name",
    "Sample investigation",
  ].map((name, index) => ({
    name,
    reportItemId: String(index),
    value: "12.5",
    unit: "units",
    range: "Example reference",
    category: "Sample department",
  })),
};
const samplePatient = {
  name: "Sample patient",
  id: "PREVIEW",
  age: 30,
  gender: "Female",
};

function initialSettings(testId) {
  return testId
    ? {
        startNewPage: false,
        rows: null,
        fontSize: null,
        rowPadding: null,
        interpretations: [],
        interpretationTemplates: [],
      }
    : {
        modes: {
          with: { ...defaultReportLayout },
          without: { ...defaultReportLayout },
        },
      };
}

function printCalibration() {
  const sheet = window.open("", "sangam-calibration", "width=800,height=850");
  if (!sheet)
    throw new Error("Allow pop-ups to open the printer calibration sheet.");
  sheet.document.open();
  sheet.document.write(
    "<!doctype html><title>Sangam Printer Calibration</title><style>@page{size:A4;margin:0}body{font:14px Arial;margin:12mm}section{width:100mm;height:100mm;border:1px solid;box-sizing:border-box}p{max-width:140mm}</style><h1>Printer calibration</h1><p>Print on A4 at actual size. Measure the width and height of the square. Both should be 100 mm. If the scale is correct, enter the horizontal and vertical offsets in Report Designer to align the printed content.</p><section></section>",
  );
  sheet.document.close();
  sheet.focus();
  sheet.print();
}

export default function ReportDesigner({ testId, standalone = false }) {
  const [open, setOpen] = useState(standalone);
  const [record, setRecord] = useState(null);
  const [settings, setSettings] = useState(null);
  const [enabled, setEnabled] = useState(true);
  const [mode, setMode] = useState("with");
  const [reason, setReason] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [preview, setPreview] = useState(null);
  const [interpSyncKey, setInterpSyncKey] = useState(0);
  const previewRef = useRef(null);

  useEffect(() => {
    if (!preview) return;
    const viewport = previewRef.current;
    if (!viewport) return;
    viewport.scrollTop = 0;
    viewport.scrollIntoView({ block: "start" });
  }, [preview, mode]);

  function load(data) {
    const selected = data.draft ?? data.approved;
    setRecord(data);
    setSettings(selected?.settings ?? initialSettings(testId));
    setEnabled(selected?.enabled ?? true);
    setInterpSyncKey((n) => n + 1);
    setDirty(false);
    setReason("");
  }

  useEffect(() => {
    if (!open) return;
    let active = true;
    setMessage("");
    api
      .getReportDesign(testId)
      .then((data) => {
        if (active) load(data);
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      });
    return () => {
      active = false;
    };
  }, [testId, open]);

  function edit(next) {
    setSettings(next);
    setDirty(true);
    setPreview(null);
    setActionError("");
  }

  function editMode(patch) {
    edit({
      ...settings,
      modes: {
        ...settings.modes,
        [mode]: { ...settings.modes[mode], ...patch },
      },
    });
  }

  async function run(action, version) {
    setBusy(true);
    setMessage("");
    setActionError("");
    const target = testId ? { testId } : {};
    const base = {
      ...target,
      revision: record.revision,
      reason: reason.trim(),
    };
    const payloadSettings =
      testId && Array.isArray(settings?.interpretationTemplates)
        ? buildTestDesignSettingsWithTemplates(
            settings,
            settings.interpretationTemplates,
            { filterEmpty: true },
          )
        : settings;
    try {
      if (action === "preview") {
        const validated = await api.previewReportDesign({
          ...target,
          settings: payloadSettings,
        });
        setPreview(testId ? { tests: { [testId]: validated } } : validated);
        setMessage("Report layout validated.");
      } else {
        const actions = {
          save: () =>
            api.saveReportDesign({
              ...base,
              enabled,
              settings: payloadSettings,
            }),
          approve: () => api.approveReportDesign(base),
          discard: () => api.discardReportDesign(base),
          restore: () => api.restoreReportDesign({ ...base, version }),
        };
        load(await actions[action]());
        if (action === "approve" || action === "restore")
          publishClinicalConfigurationChange();
        setPreview(null);
        setMessage(
          {
            save: "Draft saved.",
            approve: "Version approved.",
            discard: "Draft discarded.",
            restore: "Previous version restored.",
          }[action],
        );
      }
    } catch (error) {
      const detail = error.details?.[0]?.message;
      setActionError(detail || error.message);
    } finally {
      setBusy(false);
    }
  }

  const needsReason = busy || reason.trim().length < 3;
  const Container = standalone ? "section" : "details";
  return (
    <Container
      className="report-designer settings-card"
      onToggle={
        standalone
          ? undefined
          : (event) => {
              if (event.currentTarget.open) setOpen(true);
            }
      }
    >
      {standalone ? (
        <h2>Customize printer and report layout</h2>
      ) : (
        <summary>Report layout and interpretations</summary>
      )}
      {!record && !message && (standalone || open) && (
        <p role="status">Loading report design?</p>
      )}
      {message && <p role="status">{message}</p>}
      {record && settings && (
        <>
          <p>
            {record.approved
              ? "Approved version " + record.approved.version
              : "Default layout"}
            {record.draft ? " · Draft saved" : ""}
          </p>
          <fieldset disabled={busy}>
            <label className="report-design-toggle">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => {
                  setEnabled(event.target.checked);
                  setDirty(true);
                  setPreview(null);
                }}
              />{" "}
              Enable configuration
            </label>
            {testId ? (
              <>
                <label className="report-design-toggle">
                  <input
                    type="checkbox"
                    checked={settings.startNewPage}
                    onChange={(event) =>
                      edit({ ...settings, startNewPage: event.target.checked })
                    }
                  />{" "}
                  Start this investigation on a separate page
                </label>
                <label className="form-field">
                  Maximum rows for this investigation
                  <input
                    type="number"
                    min="3"
                    max="12"
                    placeholder="Use report layout"
                    value={settings.rows ?? ""}
                    onChange={(event) =>
                      edit({
                        ...settings,
                        rows:
                          event.target.value === ""
                            ? null
                            : Number(event.target.value),
                      })
                    }
                  />
                </label>
                <div className="report-design-grid">
                  {fields
                    .filter(([key]) => ["fontSize", "rowPadding"].includes(key))
                    .map(([key, label, min, max, step]) => (
                      <label className="form-field" key={key}>
                        {label}
                        <input
                          type="number"
                          min={min}
                          max={max}
                          step={step || 1}
                          placeholder="Use report layout"
                          value={settings[key] ?? ""}
                          onChange={(event) =>
                            edit({
                              ...settings,
                              [key]:
                                event.target.value === ""
                                  ? null
                                  : Number(event.target.value),
                            })
                          }
                        />
                      </label>
                    ))}
                </div>
                <div className="report-design-interpretations">
                  <div className="report-design-interp-head">
                    <h3>Interpretation templates</h3>
                    <button
                      type="button"
                      className="secondary small"
                      disabled={
                        extractTemplatesFromSettings(settings).length >= 20
                      }
                      onClick={() => {
                        const current = extractTemplatesFromSettings(settings);
                        edit(
                          buildTestDesignSettingsWithTemplates(
                            settings,
                            [
                              ...current,
                              createBlankInterpretationTemplate(current.length),
                            ],
                            { filterEmpty: false },
                          ),
                        );
                      }}
                    >
                      Add interpretation
                    </button>
                  </div>
                  {extractTemplatesFromSettings(settings).map(
                    (tpl, index, all) => (
                      <div key={tpl.id} className="report-design-interp-card">
                        <div className="report-design-interp-row">
                          <input
                            type="text"
                            aria-label={`Interpretation heading ${index + 1}`}
                            maxLength={200}
                            value={tpl.title}
                            placeholder="Interpretation heading"
                            onChange={(event) => {
                              const nextList = all.map((item, i) =>
                                i === index
                                  ? { ...item, title: event.target.value }
                                  : item,
                              );
                              edit(
                                buildTestDesignSettingsWithTemplates(
                                  settings,
                                  nextList,
                                  { filterEmpty: false },
                                ),
                              );
                            }}
                          />
                          <label>
                            <input
                              type="checkbox"
                              checked={tpl.defaultVisible !== false}
                              onChange={(event) => {
                                const nextList = all.map((item, i) =>
                                  i === index
                                    ? {
                                        ...item,
                                        defaultVisible: event.target.checked,
                                      }
                                    : item,
                                );
                                edit(
                                  buildTestDesignSettingsWithTemplates(
                                    settings,
                                    nextList,
                                    { filterEmpty: false },
                                  ),
                                );
                              }}
                            />{" "}
                            Show in Report
                          </label>
                          <label>
                            <input
                              type="checkbox"
                              checked={tpl.autoLoadOnBooking !== false}
                              onChange={(event) => {
                                const nextList = all.map((item, i) =>
                                  i === index
                                    ? {
                                        ...item,
                                        autoLoadOnBooking: event.target.checked,
                                      }
                                    : item,
                                );
                                edit(
                                  buildTestDesignSettingsWithTemplates(
                                    settings,
                                    nextList,
                                    { filterEmpty: false },
                                  ),
                                );
                              }}
                            />{" "}
                            Auto-Load
                          </label>
                          <button
                            type="button"
                            className="secondary small"
                            onClick={() => {
                              if (
                                !window.confirm(
                                  `Remove interpretation template "${tpl.title || `#${index + 1}`}"?`,
                                )
                              )
                                return;
                              const nextList = all.filter(
                                (_, i) => i !== index,
                              );
                              edit(
                                buildTestDesignSettingsWithTemplates(
                                  settings,
                                  nextList,
                                  { filterEmpty: false },
                                ),
                              );
                            }}
                          >
                            Remove
                          </button>
                        </div>
                        <RichTextEditor
                          value={tpl.contentHtml}
                          externalSyncKey={interpSyncKey}
                          minHeight={140}
                          onChange={(html) => {
                            const nextList = all.map((item, i) =>
                              i === index
                                ? { ...item, contentHtml: html }
                                : item,
                            );
                            edit(
                              buildTestDesignSettingsWithTemplates(
                                settings,
                                nextList,
                                { filterEmpty: false },
                              ),
                            );
                          }}
                          ariaLabel={`Interpretation template ${index + 1}`}
                        />
                      </div>
                    ),
                  )}
                </div>
              </>
            ) : (
              <>
                <label className="form-field">
                  Letterhead mode{" "}
                  <select
                    value={mode}
                    onChange={(event) => setMode(event.target.value)}
                  >
                    <option value="with">With letterhead</option>
                    <option value="without">Without letterhead</option>
                  </select>
                </label>
                <div className="report-design-grid">
                  {fields.map(([key, label, min, max, step]) => (
                    <label className="form-field" key={key}>
                      {label}
                      <input
                        type="number"
                        min={min}
                        max={max}
                        step={step || 1}
                        value={settings.modes[mode][key] ?? ""}
                        onChange={(event) =>
                          editMode({
                            [key]:
                              event.target.value === ""
                                ? null
                                : Number(event.target.value),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
                {[
                  ["showInterpretation", "Show interpretation"],
                  ["showSignature", "Show signature"],
                  ["showLogo", "Show separate logo"],
                  ["showWatermark", "Show separate watermark"],
                ].map(([key, label]) => (
                  <label className="report-design-toggle" key={key}>
                    <input
                      type="checkbox"
                      checked={settings.modes[mode][key]}
                      onChange={(event) =>
                        editMode({ [key]: event.target.checked })
                      }
                    />{" "}
                    {label}
                  </label>
                ))}
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    try {
                      printCalibration();
                    } catch (error) {
                      setMessage(error.message);
                    }
                  }}
                >
                  Print calibration sheet
                </button>
              </>
            )}
          </fieldset>
          <label className="form-field">
            Change reason{" "}
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <div className="report-design-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => run("preview")}
            >
              Validate and preview
            </button>
            <button
              type="button"
              className="secondary"
              disabled={needsReason || !dirty}
              onClick={() => run("save")}
            >
              Save draft
            </button>
            <button
              type="button"
              disabled={needsReason || dirty || !record.draft}
              onClick={() => run("approve")}
            >
              Approve draft
            </button>
            {record.draft && (
              <button
                type="button"
                className="secondary"
                disabled={needsReason}
                onClick={() => {
                  if (window.confirm("Discard the saved report design draft?"))
                    run("discard");
                }}
              >
                Discard draft
              </button>
            )}
          </div>
          {actionError && (
            <p className="report-design-error" role="alert">
              {actionError}
            </p>
          )}
          {preview && (
            <section aria-labelledby="report-design-preview-title">
              <h3 id="report-design-preview-title">
                {mode === "without"
                  ? "Without Letterhead preview"
                  : "With Letterhead preview"}
              </h3>
              <div className="report-design-preview" ref={previewRef}>
                <ReportDocument
                  report={{
                    ...sample,
                    tests: testId
                      ? sample.tests.map((row) => ({
                          ...row,
                          bookableTestId: testId,
                        }))
                      : sample.tests,
                    reportDesignSnapshot: enabled
                      ? preview
                      : { assets: preview.assets },
                  }}
                  patient={samplePatient}
                  withoutLetterhead={mode === "without"}
                />
              </div>
            </section>
          )}
          <details className="report-design-history">
            <summary>Version history</summary>
            {record.history.length === 0 ? (
              <p>No approved versions.</p>
            ) : (
              record.history
                .slice()
                .reverse()
                .map((entry) => (
                  <details key={entry.version}>
                    <summary>
                      Version {entry.version} · {entry.reason}
                    </summary>
                    <p>
                      {new Date(entry.at).toLocaleString()} ·{" "}
                      {entry.enabled ? "Enabled" : "Disabled"}
                    </p>
                    <pre>{JSON.stringify(entry.settings, null, 2)}</pre>
                    <button
                      type="button"
                      className="secondary"
                      disabled={needsReason}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Restore this version as the current approved design?",
                          )
                        )
                          run("restore", entry.version);
                      }}
                    >
                      Restore this version
                    </button>
                  </details>
                ))
            )}
          </details>
        </>
      )}
    </Container>
  );
}
