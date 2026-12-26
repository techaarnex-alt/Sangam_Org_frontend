import React, { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { LuArrowDown, LuArrowLeftRight, LuArrowUpDown, LuList, LuType, LuColumns2, LuPrinter, LuEye, LuSave, LuCheck, LuHistory, LuFileText, LuTrash2, LuX } from "react-icons/lu";
import { publishClinicalConfigurationChange } from "../../utils/abnormalPresentation";
import { defaultReportLayout, resolveApprovedLayout } from "../../utils/reportLayout";
import {
  buildTestDesignSettingsWithTemplates,
  createBlankInterpretationTemplate,
  extractTemplatesFromSettings,
} from "../../utils/interpretationTemplates";
import RichTextEditor from "../common/RichTextEditor";
import ReportDocument from "../reports/ReportDocument";
import PrinterStudioPreview from "./PrinterStudioPreview";
import "./ReportDesigner.css";

const fields = [
  ["top", "Top margin", 35, 75, 1, "mm", LuArrowDown],
  ["side", "Side margins", 8, 22, 1, "mm", LuArrowLeftRight],
  ["x", "Horizontal calibration", -8, 8, 0.1, "mm", LuArrowLeftRight],
  ["y", "Vertical calibration", -8, 8, 0.1, "mm", LuArrowUpDown],
  ["rows", "Maximum rows per page", 3, 20, 1, "rows", LuList],
  ["fontSize", "Table font size", 10, 16, 1, "px", LuType],
  ["rowPadding", "Vertical row padding", 1, 4, 0.1, "mm", LuArrowUpDown],
  ["nameWidth", "Test name column", 28, 50, 1, "%", LuColumns2],
];
const visibilityFields = [
  ["showInterpretation", "Interpretation"],
  ["showSignature", "Signature"],
  ["showLogo", "Separate logo"],
  ["showWatermark", "Separate watermark"],
];
const offsetDirections = {
  left: ["x", 1], right: ["x", -1], high: ["y", 1], low: ["y", -1],
};
const signed = (value) => `${value > 0 ? "+" : ""}${Number(value.toFixed(3))}`;
function clampField(key, value) {
  const [, , min, max, step] = fields.find(([name]) => name === key);
  return Number(Math.min(max, Math.max(min, Math.round(value / step) * step)).toFixed(2));
}

function describeField(key, value, delta, unit) {
  if (key === "top") return delta ? `Content moves ${Math.abs(Number(signed(delta)))} mm ${delta > 0 ? "down" : "up"}.` : "Space above the report content.";
  if (key === "x" || key === "y") {
    const direction = key === "x" ? (delta > 0 ? "right" : "left") : (delta > 0 ? "down" : "up");
    return delta ? `Content shifts ${Math.abs(Number(signed(delta)))} mm ${direction}.`
      : (key === "x" ? "Positive shifts right." : "Positive shifts down.");
  }
  if (key === "side") return delta ? `Available width ${delta > 0 ? "decreases" : "increases"} by ${Math.abs(Number(signed(delta * 2)))} mm.` : "Space on each side of the report.";
  if (key === "rows") return `Up to ${value} result rows per page, subject to available space.`;
  if (key === "fontSize") return delta ? `Table text is ${Math.abs(Number(signed(delta)))} ${unit} ${delta > 0 ? "larger" : "smaller"}.` : "Text size inside the results table.";
  if (key === "rowPadding") return "Space above and below each result row.";
  return `${value}% of the table width is reserved for test names.`;
}

function CalibrationAssistant({ layout, onApply }) {
  const [direction, setDirection] = useState("right");
  const [distance, setDistance] = useState("");
  const [axis, multiplier] = offsetDirections[direction];
  const measurement = Number(distance);
  const valid = distance.trim() !== "" && Number.isFinite(measurement) && measurement > 0;
  const requested = layout[axis] + multiplier * measurement;
  const correction = valid ? clampField(axis, requested) : null;

  return (
    <details className="printer-calibration">
      <summary>Guided printer calibration</summary>
      <p>Print on A4 at Actual size (100%). The calibration square should measure 100 × 100 mm. Measure the offset on your printed sample before adjusting alignment.</p>
      <div className="printer-calibration-fields">
        <label>Printed content is
          <select value={direction} onChange={(event) => setDirection(event.target.value)}>
            <option value="left">Too far left</option><option value="right">Too far right</option>
            <option value="high">Too high</option><option value="low">Too low</option>
          </select>
        </label>
        <label>Measured offset (mm)
          <input type="number" min="0" step="any" value={distance} onChange={(event) => setDistance(event.target.value)} />
        </label>
      </div>
      {correction !== null && (
        <p role="status">Suggested {axis === "x" ? "horizontal" : "vertical"} calibration: <strong>{signed(layout[axis])} → {signed(correction)} mm</strong>
          {(requested < -8 || requested > 8) && " (limited to the allowed range)"}
        </p>
      )}
      <button type="button" className="secondary small" disabled={correction === null || correction === layout[axis]}
        onClick={() => { onApply({ [axis]: correction }); setDistance(""); }}>Apply to preview</button>
    </details>
  );
}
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
  const [reasonAction, setReasonAction] = useState(null);
  const reasonDialog = useRef(null);
  const reasonInput = useRef(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [preview, setPreview] = useState(null);
  const [interpSyncKey, setInterpSyncKey] = useState(0);
  const [previewAssets, setPreviewAssets] = useState();
  const [lastAdjustment, setLastAdjustment] = useState(null);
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
    setLastAdjustment(null);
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

  useEffect(() => {
    if (!open || testId) return;
    let active = true;
    api.previewReportDesign({ settings: initialSettings() })
      .then((data) => { if (active) setPreviewAssets(data.assets); })
      .catch(() => {});
    return () => { active = false; };
  }, [open, testId]);

  function edit(next) {
    setSettings(next);
    setDirty(true);
    setPreview(null);
    setActionError("");
  }

  function editMode(patch) {
    const key = Object.keys(patch)[0];
    if (fields.some(([field]) => field === key)) setLastAdjustment({ mode, key });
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
        if (testId) setPreview({ tests: { [testId]: validated } });
        else setPreviewAssets(validated.assets);
        setMessage("Report layout validated.");
      } else {
        const saveDraft = () => api.saveReportDesign({
          ...base,
          enabled,
          settings: payloadSettings,
        });
        const actions = {
          save: saveDraft,
          approve: async () => {
            if (testId || !dirty) return api.approveReportDesign(base);
            const draft = await saveDraft();
            load(draft);
            setReason(base.reason);
            return api.approveReportDesign({ ...base, revision: draft.revision });
          },
          discard: () => api.discardReportDesign(base),
          restore: () => api.restoreReportDesign({ ...base, version }),
        };
        load(await actions[action]());
        if (action === "save" && !testId) setReason(base.reason);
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
      return true;
    } catch (error) {
      const detail = error.details?.[0]?.message;
      setActionError(detail || error.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const needsReason = busy || reason.trim().length < 3;
  const requestAction = (action, version) => {
    if (testId || action === "preview") return run(action, version);
    setActionError("");
    setReasonAction({ action, version });
    reasonDialog.current.showModal();
    reasonInput.current.focus();
  };
  const approvalLabel = !testId && dirty ? "Save & approve" : "Approve draft";
  const reasonTitle = {
    save: "Save draft",
    approve: approvalLabel,
    discard: "Discard draft",
    restore: "Restore approved version",
  }[reasonAction?.action];
  const workflowActions = (
    <div className="report-design-actions">
      <button type="button" className="secondary" disabled={busy} onClick={() => requestAction("preview")}>
        <span className="report-design-icon-label"><LuEye aria-hidden="true" /> Validate and preview</span>
      </button>
      <button type="button" className="secondary" disabled={busy || !dirty || Boolean(testId && needsReason)} onClick={() => requestAction("save")}>
        <span className="report-design-icon-label"><LuSave aria-hidden="true" /> Save draft</span>
      </button>
      <button type="button" disabled={busy || (testId ? needsReason || dirty || !record?.draft : !dirty && !record?.draft)} onClick={() => requestAction("approve")}>
        <span className="report-design-icon-label"><LuCheck aria-hidden="true" /> {approvalLabel}</span>
      </button>
      {record?.draft && (
        <button type="button" className="secondary" disabled={busy || Boolean(testId && needsReason)}
          onClick={() => {
            if (!testId || window.confirm("Discard the saved report design draft?")) requestAction("discard");
          }}>
          <span className="report-design-icon-label"><LuTrash2 aria-hidden="true" /> Discard draft</span>
        </button>
      )}
    </div>
  );
  const approvedSettings = record?.approved?.settings ?? initialSettings(testId);
  const approvedEnabled = record?.approved?.enabled ?? true;
  const originalMode = approvedSettings.modes?.[mode];
  const editedMode = settings?.modes?.[mode];
  const previewModes = editedMode && Object.fromEntries(Object.entries(settings.modes).map(([name, values]) => [
    name, Object.fromEntries(Object.entries({ ...defaultReportLayout, ...values }).map(([key, value]) => [
      key, value === null ? defaultReportLayout[key] : value,
    ])),
  ]));
  const effectiveMode = previewModes ? resolveApprovedLayout({ modes: previewModes }, mode === "without") : null;
  const adjustedField = lastAdjustment?.mode === mode && enabled
    ? fields.find(([key]) => key === lastAdjustment.key && editedMode?.[key] != null)
    : null;
  const comparisonChanges = editedMode ? [
    ...(enabled !== approvedEnabled ? [{ title: "Configuration", from: approvedEnabled ? "Enabled" : "Disabled", to: enabled ? "Enabled" : "Disabled" }] : []),
    ...fields.filter(([key]) => editedMode[key] !== originalMode?.[key]).map(([key, title, , , , unit]) => ({
      title, from: `${originalMode?.[key]} ${unit}`, to: editedMode[key] == null ? "Empty" : `${editedMode[key]} ${unit} (${signed(editedMode[key] - originalMode?.[key])})`,
    })),
    ...visibilityFields.filter(([key]) => editedMode[key] !== originalMode?.[key]).map(([key, title]) => ({
      title, from: originalMode?.[key] ? "Shown" : "Hidden", to: editedMode[key] ? "Shown" : "Hidden",
    })),
  ] : [];
  const configurationToggle = (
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
  );
  const Container = standalone ? "section" : "details";
  return (
    <Container
      className={`report-designer settings-card${standalone ? " report-designer-standalone" : ""}`}
      onToggle={
        standalone
          ? undefined
          : (event) => {
              if (event.currentTarget.open) setOpen(true);
            }
      }
    >
      {standalone ? (
        <header className="printer-studio-header">
          <h2 className="report-design-icon-label"><LuPrinter aria-hidden="true" /> Report Layout &amp; Printer Calibration Studio</h2>
          {record && settings && !testId && workflowActions}
        </header>
      ) : (
        <summary>Report layout and interpretations</summary>
      )}
      {!record && !message && (standalone || open) && (
        <p className="report-design-loading" role="status">
          <span className="report-design-loading-spinner" aria-hidden="true" />
          Loading report design…
        </p>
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
          {testId ? (
            <div className="printer-studio-controls">
              <fieldset disabled={busy}>
                {configurationToggle}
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
              </fieldset>
            </div>
          ) : (
            <div className="printer-studio">
                <fieldset disabled={busy} className="printer-control-section printer-slider-dock">
                  <h3>Layout adjustments</h3>
                  <div className="report-design-grid printer-slider-grid">
                  {fields.map(([key, label, min, max, step, unit, Icon]) => {
                    const approvedValue = originalMode?.[key] ?? defaultReportLayout[key];
                    const value = editedMode[key];
                    const numeric = value ?? approvedValue;
                    const delta = numeric - approvedValue;
                    const changed = value != null && delta !== 0;
                    return <div className={`form-field report-design-number${changed ? " is-modified" : ""}`} key={key}>
                      <div className="printer-slider-heading">
                        <label htmlFor={`printer-layout-${key}`} className="report-design-icon-label"><Icon aria-hidden="true" /> {label}</label>
                        <span className="printer-current-value">{value == null ? "—" : `${value} ${unit}`}</span>
                      </div>
                      <input type="range" min={min} max={max} step={step} value={numeric}
                        aria-label={`Adjust ${label}`} aria-valuetext={`${numeric} ${unit}`}
                        onChange={(event) => editMode({ [key]: Number(event.target.value) })} />
                      <div className="printer-stepper">
                      <button type="button" className="secondary small" aria-label={`Decrease ${label}`} disabled={numeric <= min}
                        onClick={() => editMode({ [key]: clampField(key, numeric - step) })}>−</button>
                      <input
                        id={`printer-layout-${key}`}
                        aria-describedby={`printer-layout-range-${key}`}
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
                      <button type="button" className="secondary small" aria-label={`Increase ${label}`} disabled={numeric >= max}
                        onClick={() => editMode({ [key]: clampField(key, numeric + step) })}>+</button>
                      </div>
                      <div className="printer-slider-footer">
                        <small id={`printer-layout-range-${key}`}>{min}–{max} {unit} · Approved {approvedValue}{changed && <strong className="printer-value-delta"> {signed(delta)}</strong>}</small>
                        <button type="button" className="secondary small printer-reset-value" disabled={value === approvedValue}
                          aria-label={`Reset ${label} to approved value`} onClick={() => editMode({ [key]: approvedValue })}>Reset</button>
                      </div>
                      {changed && <small>{describeField(key, numeric, delta, unit)}</small>}
                      {effectiveMode?.[key] !== previewModes[mode][key] && <small>Preview uses {effectiveMode[key]} {unit} from the letterhead layout.</small>}
                    </div>;
                  })}
                  </div>
                </fieldset>

              <div className="printer-workspace">
                <fieldset className="printer-side-panel printer-side-left" aria-label="Paper and report settings" disabled={busy}>
                  {configurationToggle}
                <section className="printer-control-section printer-mode-section">
                <label className="form-field">
                  <span className="report-design-icon-label"><LuFileText aria-hidden="true" /> Letterhead mode</span>
                  <select
                    value={mode}
                    onChange={(event) => { setMode(event.target.value); setLastAdjustment(null); }}
                  >
                    <option value="with">With letterhead</option>
                    <option value="without">Without letterhead</option>
                  </select>
                </label>
                </section>

                <section className="printer-control-section">
                <h3>Report elements</h3>
                {visibilityFields.map(([key, label]) => (
                  <label className="report-design-toggle" key={key}>
                    <input
                      type="checkbox"
                      checked={settings.modes[mode][key]}
                      onChange={(event) =>
                        editMode({ [key]: event.target.checked })
                      }
                    />{" "}
                    Show {label.toLowerCase()}
                  </label>
                ))}
                </section>

                <section className="printer-control-section">
                    <h3>Printer calibration</h3>
                    <button type="button" className="secondary small printer-calibration-print" onClick={() => {
                      try { printCalibration(); } catch (error) { setMessage(error.message); }
                    }}><span className="report-design-icon-label"><LuPrinter aria-hidden="true" /> Print calibration sheet</span></button>
                </section>

                </fieldset>
                <div className="printer-workspace-preview">
            <PrinterStudioPreview
              report={{ ...sample, tests: Array.from({ length: 24 }, (_, index) => ({
                ...sample.tests[index % sample.tests.length],
                reportItemId: String(index),
              })), reportDesignSnapshot: { assets: previewAssets, ...(enabled && { modes: previewModes }) } }}
              patient={samplePatient}
              mode={mode}
              adjustment={adjustedField ? {
                key: adjustedField[0],
                label: adjustedField[1],
                value: effectiveMode[adjustedField[0]],
                unit: adjustedField[5],
              } : null}
              approvedDesign={{ assets: previewAssets, ...(approvedEnabled && { modes: approvedSettings.modes }) }}
              disabled={busy || !enabled}
              onGuide={(key, value) => editMode({ [key]: clampField(key, value) })}
            />

                </div>
                <fieldset className="printer-side-panel printer-side-right" aria-label="Comparison and guided calibration" disabled={busy}>
                <section className="printer-control-section">
                <h3>Changes to {mode === "with" ? "letterhead" : "plain paper"} layout</h3>
                {comparisonChanges.length ? <ul className="printer-changes">
                  {comparisonChanges.map(({ title, from, to }) => <li key={title}><strong>{title}</strong> <span>{from} → {to}</span></li>)}
                </ul> : <p>No differences from the approved layout in this mode.</p>}
                <button
                  type="button"
                  className="secondary small"
                  disabled={JSON.stringify(settings) === JSON.stringify(approvedSettings) && enabled === approvedEnabled}
                  onClick={() => { edit(approvedSettings); setEnabled(approvedEnabled); setLastAdjustment(null); }}
                >
                  Reset all to approved
                </button>
                </section>

                    <CalibrationAssistant key={mode} layout={effectiveMode} onApply={editMode} />
                </fieldset>
              </div>
            </div>
          )}
          {(!standalone || testId) && <div>
          {testId && (
          <label className="form-field">
            Change reason{" "}
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          )}
          {workflowActions}
          </div>}
          {actionError && !reasonAction && (
            <p className="report-design-error" role="alert">
              {actionError}
            </p>
          )}
          {testId && preview && (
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
            <summary><span className="report-design-icon-label"><LuHistory aria-hidden="true" /> Version history</span></summary>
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
                      disabled={busy || Boolean(testId && needsReason)}
                      onClick={() => {
                        if (
                          !testId || window.confirm(
                            "Restore this version as the current approved design?",
                          )
                        )
                          requestAction("restore", entry.version);
                      }}
                    >
                      Restore this version
                    </button>
                  </details>
                ))
            )}
          </details>
          {!testId && (
            <dialog ref={reasonDialog} className="printer-reason-dialog" aria-labelledby="printer-reason-title"
              onCancel={(event) => { if (busy) event.preventDefault(); }}
              onClose={() => { setReasonAction(null); setActionError(""); }}>
              <form onSubmit={async (event) => {
                event.preventDefault();
                if (!reasonAction || needsReason) return;
                if (await run(reasonAction.action, reasonAction.version)) reasonDialog.current.close();
              }}>
                <h3 id="printer-reason-title">{reasonTitle}</h3>
                <label htmlFor="printer-change-reason">Change reason</label>
                <textarea ref={reasonInput} id="printer-change-reason" value={reason}
                  onChange={(event) => setReason(event.target.value)} rows={3} minLength={3} maxLength={500}
                  required disabled={busy} placeholder="Enter at least 3 characters" />
                {actionError && <p className="report-design-error" role="alert">{actionError}</p>}
                <div className="report-design-actions">
                  <button type="button" className="secondary" disabled={busy} onClick={() => reasonDialog.current.close()}>
                    <span className="report-design-icon-label"><LuX aria-hidden="true" /> Cancel</span>
                  </button>
                  <button type="submit" disabled={needsReason} aria-busy={busy}>
                    <span className="report-design-icon-label">
                      {busy ? <span className="report-design-loading-spinner" aria-hidden="true" /> : <LuCheck aria-hidden="true" />}
                      {busy ? "Submitting…" : reasonTitle}
                    </span>
                  </button>
                </div>
              </form>
            </dialog>
          )}
        </>
      )}
    </Container>
  );
}
