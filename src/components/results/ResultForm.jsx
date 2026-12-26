import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  LuGripVertical,
  LuSave,
  LuCheck,
  LuCircleAlert,
  LuCalculator,
} from "react-icons/lu";
import {
  patientName,
  date,
  sortTestsByCatalogueOrder,
} from "../../utils/helpers";
import { abnormalPresentation } from "../../utils/abnormalPresentation";
import { publishClinicalConfigurationChange } from "../../utils/abnormalPresentation";
import {
  buildTestDesignSettingsWithTemplates,
  extractTemplatesFromSettings,
} from "../../utils/interpretationTemplates";
import {
  computeInterpretationContentHash,
  hasMeaningfulInterpretationContent,
  sanitizeInterpretationHtml,
} from "../../utils/sanitizeHtml";
import PatientInterpretationsPanel, {
  isClinicalReviewValidForItem,
  normalizeServicesForInterpretations,
} from "../common/PatientInterpretationsPanel";
import {
  getResultFlag,
  qualitativeOptions,
  selectReferenceRange,
} from "../../utils/referenceRange";
import { useApp } from "../../context/AppContext";
import { api } from "../../api";
import { resultObservation } from "./resultObservation";
import {
  canPreviewLocally,
  localFormulaPreview,
  previewSourceRows,
  serverPreviewBody,
} from "./localFormulaPreview";

function ManualOverride({ testName, onSet, onClear, applied, disabled }) {
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const ready = Boolean(value.trim()) && reason.trim().length >= 5;

  return (
    <details className="result-manual-override">
      <summary tabIndex={-1}>Manual override</summary>
      <div
        className="result-manual-override-fields"
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target.tagName === "INPUT")
            event.preventDefault();
        }}
      >
        <label>
          Override value
          <input
            aria-label={testName + " override value"}
            value={value}
            maxLength={100}
            disabled={disabled}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
        <label>
          Clinical reason (at least 5 characters)
          <textarea
            aria-label={testName + " override reason"}
            value={reason}
            maxLength={1000}
            disabled={disabled}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <div className="result-manual-override-actions">
          <button
            type="button"
            className="secondary"
            disabled={!ready || disabled}
            onClick={() =>
              onSet({ value: value.trim(), reason: reason.trim() })
            }
          >
            Set override
          </button>
          {applied && (
            <button
              type="button"
              className="secondary"
              disabled={disabled}
              onClick={onClear}
            >
              Clear unsaved override
            </button>
          )}
        </div>
      </div>
    </details>
  );
}

export default function ResultForm({ report, patient, onFinalise }) {
  const { testGroups, reorderReportTests, currentUser, applySavedReport } =
    useApp();
  const [calculated, setCalculated] = useState(null);
  const [savedRows, setSavedRows] = useState({});
  const [clinicalRanges, setClinicalRanges] = useState(null);
  const [interpretation, setInterpretation] = useState(
    report.interpretation ?? "",
  );
  const interpretationEdited = useRef(false);
  const [structuredInterpretations, setStructuredInterpretations] = useState(
    () => (Array.isArray(report.interpretations) ? report.interpretations : []),
  );
  const [hasStructuredField, setHasStructuredField] = useState(() =>
    Array.isArray(report.interpretations),
  );
  const structuredDirtyRef = useRef(false);
  const [structuredSyncKey, setStructuredSyncKey] = useState(0);
  const lastServerInterpJsonRef = useRef(
    JSON.stringify(
      Array.isArray(report.interpretations) ? report.interpretations : null,
    ),
  );
  const latestVersionRef = useRef(report.version ?? 1);
  const [approvedTemplatesByTest, setApprovedTemplatesByTest] = useState({});
  const [previewError, setPreviewError] = useState(null);
  const [calculationMessage, setCalculationMessage] = useState("");
  const [overrides, setOverrides] = useState({});
  const [savingResults, setSavingResults] = useState(false);
  const [allowPartial, setAllowPartial] = useState(false);
  const [applyingFormulas, setApplyingFormulas] = useState(false);
  const [mappingMessage, setMappingMessage] = useState("");
  const [formulaPreviews, setFormulaPreviews] = useState({});
  const applyLatest = useRef(null);
  const canOverride = ["administrator", "pathologist"].includes(
    currentUser?.role,
  );
  const canApplyFormulas = canOverride || currentUser?.role === "technician";

  // 1. Initial order:
  // If report has explicit custom order, preserve its saved displayOrder.
  // Otherwise, default strictly to Test Catalogue order.
  const [orderedRows, setOrderedRows] = useState(() => {
    const rawTests = report.tests || [];
    if (report.hasCustomItemOrder) {
      return [...rawTests].sort(
        (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0),
      );
    }
    return sortTestsByCatalogueOrder(rawTests, testGroups);
  });

  // Keep orderedRows in sync if external report changes and user hasn't edited order locally
  useEffect(() => {
    const rawTests = report.tests || [];
    if (report.hasCustomItemOrder) {
      setOrderedRows(
        [...rawTests].sort(
          (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0),
        ),
      );
    } else {
      setOrderedRows(sortTestsByCatalogueOrder(rawTests, testGroups));
    }
  }, [report.tests, report.hasCustomItemOrder, testGroups]);

  // 2. Controlled values keyed by reportItemId (or test.name)
  // so values remain permanently attached to their investigation row when dragged!
  const [valuesMap, setValuesMap] = useState(() => {
    const initial = {};
    (report.tests || []).forEach((t) => {
      const key = t.reportItemId || t.name;
      initial[key] = {
        value: t.value ?? "",
        remark: t.remark || "",
      };
    });
    return initial;
  });
  const previewRows = useMemo(
    () =>
      report.tests.map((row) => {
        const saved = savedRows[row.reportItemId];
        return saved
          ? {
              ...row,
              value: saved.value,
              calculation: saved.calculation,
              calculationOverride: saved.calculationOverride,
            }
          : row;
      }),
    [report.tests, savedRows],
  );
  const useLocalPreview = canPreviewLocally(previewRows, overrides);
  const localResults = useMemo(
    () => (useLocalPreview ? localFormulaPreview(previewRows, valuesMap) : {}),
    [previewRows, valuesMap, useLocalPreview],
  );
  const previewSources = useMemo(
    () => (useLocalPreview ? [] : previewSourceRows(previewRows)),
    [previewRows, useLocalPreview],
  );
  const previewBody = serverPreviewBody(previewSources, valuesMap);

  const updateFieldValue = (key, field, val) => {
    setValuesMap((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [field]: val,
      },
    }));
  };

  useEffect(() => {
    if (!report.backendId || !previewBody || savingResults || applyingFormulas)
      return;
    const controller = new AbortController();
    setPreviewError(null);
    const timer = setTimeout(async () => {
      try {
        const preview = await api.previewResults(
          report.backendId,
          JSON.parse(previewBody),
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setCalculated({
            body: previewBody,
            rows: Object.fromEntries(preview.map((item) => [item._id, item])),
          });
        }
      } catch (err) {
        if (!controller.signal.aborted)
          setPreviewError({ body: previewBody, message: err.message });
      }
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [report.backendId, previewBody, savingResults, applyingFormulas]);

  useEffect(() => {
    const services = normalizeServicesForInterpretations(report);
    const ids = [
      ...new Set(services.map((s) => s.bookableTestId).filter(Boolean)),
    ];
    if (!ids.length) return undefined;
    let active = true;
    const loadTemplates = () => {
      api
        .getApprovedInterpretationTemplates(ids)
        .then((res) => {
          if (active && res?.templatesByTest) {
            setApprovedTemplatesByTest(res.templatesByTest);
          }
        })
        .catch(() => {});
    };
    loadTemplates();
    const channel =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel("sangam-clinical-configuration")
        : null;
    channel?.addEventListener("message", loadTemplates);
    return () => {
      active = false;
      channel?.close();
    };
  }, [report.backendId, report.bookedServices]);

  useEffect(() => {
    if (!report.backendId || !["Draft", "Pending"].includes(report.status))
      return;
    let current = true;
    let pending = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const latest = await api.getReport(report.backendId);
        if (current) {
          if (latest.version != null) latestVersionRef.current = latest.version;
          if (!interpretationEdited.current)
            setInterpretation(latest.interpretation ?? "");
          if (!structuredDirtyRef.current) {
            const incomingJson = JSON.stringify(
              Array.isArray(latest.interpretations)
                ? latest.interpretations
                : null,
            );
            if (incomingJson !== lastServerInterpJsonRef.current) {
              lastServerInterpJsonRef.current = incomingJson;
              setHasStructuredField(Array.isArray(latest.interpretations));
              setStructuredInterpretations(
                Array.isArray(latest.interpretations)
                  ? latest.interpretations
                  : [],
              );
              setStructuredSyncKey((n) => n + 1);
            }
          }
          setClinicalRanges({
            id: report.backendId,
            gender: latest.patientSnapshot?.gender,
            design: latest.reportDesignSnapshot,
            items: Object.fromEntries(
              latest.items.map((row) => [row._id, row]),
            ),
          });
        }
      } catch {
        // Keep the last available preview. Saving still uses server validation.
      } finally {
        pending = false;
      }
    }
    refresh();
    const channel =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel("sangam-clinical-configuration")
        : null;
    channel?.addEventListener("message", refresh);
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 15000);
    return () => {
      current = false;
      clearInterval(timer);
      channel?.close();
      window.removeEventListener("focus", refresh);
    };
  }, [report.backendId, report.status]);

  // Reorder & drag state
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [isDirtyOrder, setIsDirtyOrder] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [orderSuccess, setOrderSuccess] = useState(false);

  const handleDragStart = (e, index) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = "move";
    try {
      e.dataTransfer.setData("text/plain", String(index));
    } catch {}
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDrop = (e, targetIndex) => {
    e.preventDefault();
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const next = [...orderedRows];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(targetIndex, 0, moved);
    setOrderedRows(next);
    setIsDirtyOrder(true);
    setOrderError("");
    setOrderSuccess(false);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleSaveOrder = async () => {
    setSavingOrder(true);
    setOrderError("");
    setOrderSuccess(false);
    try {
      const orderedItemIds = orderedRows
        .map((t) => t.reportItemId)
        .filter(Boolean);

      if (orderedItemIds.length !== orderedRows.length) {
        throw new Error(
          "Some investigations are missing report item IDs. Please save or refresh.",
        );
      }

      await reorderReportTests(
        report.backendId || report.id || report.number,
        orderedItemIds,
      );
      setSavingOrder(false);
      setIsDirtyOrder(false);
      setOrderSuccess(true);
      setTimeout(() => setOrderSuccess(false), 3500);
    } catch (err) {
      setSavingOrder(false);
      setOrderError(
        err.message || "Failed to save investigation order. Please retry.",
      );
    }
  };

  const observations = () =>
    orderedRows.map((test) => {
      const key = test.reportItemId || test.name;
      const vals = valuesMap[key] || {};
      return {
        ...test,
        value: vals.value ?? test.value ?? "",
        remark: vals.remark !== undefined ? vals.remark : test.remark || "",
        override: overrides[key],
      };
    });

  const buildInterpretationsPayload = (list) =>
    (list || []).map((entry, idx) => ({
      id: entry.id,
      sourceTemplateId: entry.sourceTemplateId || null,
      sourceTemplateRevision: entry.sourceTemplateRevision ?? null,
      bookableTestId: entry.bookableTestId,
      bookedServiceId: entry.bookedServiceId,
      testNameSnapshot: entry.testNameSnapshot || "",
      title: String(entry.title ?? "").trim(),
      contentHtml: sanitizeInterpretationHtml(entry.contentHtml || ""),
      contentFormat: "html",
      visible: entry.visible !== false,
      order: idx,
      clinicalReview: entry.clinicalReview || {
        reviewed: false,
        contentHash: "",
      },
    }));

  const saveDraft = async () => {
    setSavingResults(true);
    setCalculationMessage("");
    try {
      const includeStructured =
        hasStructuredField || structuredDirtyRef.current;
      const payload = {
        items: observations().map(resultObservation),
        interpretation,
        ...(latestVersionRef.current
          ? { expectedVersion: latestVersionRef.current }
          : {}),
        ...(includeStructured
          ? {
              interpretations: buildInterpretationsPayload(
                structuredInterpretations,
              ),
            }
          : {}),
      };
      const result = await api.saveResults(report.backendId, payload);
      if (result.version != null) latestVersionRef.current = result.version;
      const rows = Object.fromEntries(
        result.items.map((item) => [item._id, item]),
      );
      setSavedRows(rows);
      setCalculated(null);
      setOverrides({});
      interpretationEdited.current = false;
      structuredDirtyRef.current = false;
      if (includeStructured || Array.isArray(result.interpretations)) {
        const nextList = Array.isArray(result.interpretations)
          ? result.interpretations
          : [];
        lastServerInterpJsonRef.current = JSON.stringify(
          Array.isArray(result.interpretations) ? result.interpretations : null,
        );
        setHasStructuredField(Array.isArray(result.interpretations));
        setStructuredInterpretations(nextList);
      }
      if (applySavedReport && report.id) {
        applySavedReport(report.id, result);
      }
      setCalculationMessage("Draft results and interpretations saved.");
    } catch (err) {
      setCalculationMessage(err.message);
    } finally {
      setSavingResults(false);
    }
  };

  const handleSaveInterpretationAsDefault = async (
    item,
    { reason, autoLoadOnBooking, defaultVisible },
  ) => {
    const testId = item.bookableTestId;
    const currentRecord = await api.getReportDesign(testId);
    const activeSettings =
      currentRecord?.draft?.settings ?? currentRecord?.approved?.settings ?? {};
    const existingList = extractTemplatesFromSettings(activeSettings);
    const sanitizedContent = sanitizeInterpretationHtml(item.contentHtml || "");
    if (!hasMeaningfulInterpretationContent(sanitizedContent)) {
      throw new Error(
        "Interpretation content cannot be empty when saving as default.",
      );
    }
    const existingIdx = item.sourceTemplateId
      ? existingList.findIndex(
          (tpl) => String(tpl.id) === String(item.sourceTemplateId),
        )
      : -1;
    const updatedTemplate = {
      id: existingIdx >= 0 ? existingList[existingIdx].id : item.id,
      title: String(item.title || "Clinical Interpretation").trim(),
      contentHtml: sanitizedContent,
      contentFormat: "html",
      autoLoadOnBooking: Boolean(autoLoadOnBooking),
      defaultVisible: Boolean(defaultVisible),
      order: existingIdx >= 0 ? existingIdx : existingList.length,
    };
    const nextTemplates =
      existingIdx >= 0
        ? existingList.map((tpl, i) =>
            i === existingIdx ? updatedTemplate : tpl,
          )
        : [...existingList, updatedTemplate];
    const nextSettings = buildTestDesignSettingsWithTemplates(
      activeSettings,
      nextTemplates,
      {
        filterEmpty: true,
      },
    );
    const drafted = await api.saveReportDesign({
      testId,
      revision: currentRecord.revision,
      reason,
      enabled:
        currentRecord?.draft?.enabled ??
        currentRecord?.approved?.enabled ??
        true,
      settings: nextSettings,
    });
    await api.approveReportDesign({
      testId,
      revision: drafted.revision,
      reason,
    });
    publishClinicalConfigurationChange();
  };

  const isReviewPreselected = (item) => {
    if (item.reviewDefaultOff || !item.sourceTemplateId) return false;
    const approved = approvedTemplatesByTest[String(item.bookableTestId)];
    if (!approved || approved.revision !== item.sourceTemplateRevision) return false;
    const template = approved.templates.find(({ id }) => String(id) === String(item.sourceTemplateId));
    return Boolean(template &&
      computeInterpretationContentHash(template) === computeInterpretationContentHash(item));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const obs = observations();
    const includeStructured = hasStructuredField || structuredDirtyRef.current;
    const preselectedReviews = new Set();
    if (includeStructured && structuredInterpretations.length > 0) {
      const filledServices = new Set(
        obs
          .filter(
            (row) => String(row.value ?? "").trim() || row.formulaSnapshot,
          )
          .map((row) => String(row.bookedServiceId || ""))
          .filter(Boolean),
      );
      const servicesWithItems = new Set(
        obs.map((row) => String(row.bookedServiceId || "")).filter(Boolean),
      );
      for (const item of structuredInterpretations) {
        if (item.visible === false) continue;
        if (!hasMeaningfulInterpretationContent(item.contentHtml)) continue;
        const svcId = String(item.bookedServiceId || "");
        const published =
          !allowPartial ||
          filledServices.has(svcId) ||
          !servicesWithItems.has(svcId);
        if (!published) continue;
        if (!isClinicalReviewValidForItem(item)) {
          if (isReviewPreselected(item)) {
            preselectedReviews.add(item.id);
            continue;
          }
          setCalculationMessage(
            `Please confirm clinical review ("I reviewed this interpretation for this patient.") for "${item.title || item.testNameSnapshot || "Interpretation"}" before finalising.`,
          );
          return;
        }
      }
    }
    if (preselectedReviews.size && !window.confirm(
      "Confirm that you reviewed the selected interpretations for this patient before finalising.",
    )) return;

    const finalInterpretations = preselectedReviews.size
      ? structuredInterpretations.map((item) => preselectedReviews.has(item.id)
        ? { ...item, clinicalReview: { reviewed: true, contentHash: computeInterpretationContentHash(item) } }
        : item)
      : structuredInterpretations;
    const updatedReport = {
      ...report,
      version: latestVersionRef.current ?? report.version,
      tests: obs,
      interpretation,
      ...(includeStructured
        ? {
            interpretations: buildInterpretationsPayload(
              finalInterpretations,
            ),
          }
        : {}),
    };
    onFinalise(updatedReport, event, allowPartial);
  };

  const applyFormulas = async () => {
    setApplyingFormulas(true);
    setMappingMessage("");
    try {
      const latest = await api.getReport(report.backendId);
      const result = await api.applyApprovedFormulas(report.backendId, {
        expectedVersion: latest.version,
      });
      setSavedRows(
        Object.fromEntries(result.items.map((item) => [item._id, item])),
      );
      setCalculated(null);
      const items = new Map(result.items.map((row) => [String(row._id), row]));
      const added = report.tests.filter(
        (test) =>
          !test.formulaSnapshot &&
          items.get(String(test.reportItemId))?.formulaSnapshot,
      ).length;
      if (result.applied || added) {
        setData((data) => ({
          ...data,
          reports: data.reports.map((entry) =>
            entry.id !== report.id
              ? entry
              : {
                  ...entry,
                  tests: entry.tests.map((test) => {
                    const row = items.get(String(test.reportItemId));
                    return row
                      ? {
                          ...test,
                          formulaSnapshot: row.formulaSnapshot,
                          bookedServiceId: row.bookedServiceId,
                          bookableTestId: row.bookableTestId,
                          parameterDefId: row.parameterDefId,
                          specimenContext: row.specimenContext,
                          calculationOverride: row.calculationOverride,
                          resultConfig: row.resultConfig,
                          calculation: row.calculation,
                          optional: row.optional,
                          unit: row.unitSnapshot ?? test.unit,
                          range: row.rangeSnapshot ?? test.range,
                          value: row.formulaSnapshot ? row.value : test.value,
                        }
                      : test;
                  }),
                },
          ),
        }));
      }
      setMappingMessage(
        added
          ? `Applied approved formulas to ${added} result fields.`
          : "No new approved formulas matched eligible fields in this draft.",
      );
    } catch (err) {
      setMappingMessage(err.message);
    } finally {
      setApplyingFormulas(false);
    }
  };

  useEffect(() => {
    applyLatest.current = applyFormulas;
  });
  useEffect(() => {
    if (!canApplyFormulas || !report.backendId) return;
    let current = true;
    api
      .getFormulaPreviews(report.backendId)
      .then((previews) => {
        if (!current) return;
        setFormulaPreviews(previews);
        if (Object.values(previews).some((preview) => preview.canApply)) {
          applyLatest.current();
        }
      })
      .catch((error) => {
        if (current && error.code !== "SESSION_CANCELLED")
          setMappingMessage(error.message);
      });
    return () => {
      current = false;
    };
  }, [report.backendId, canApplyFormulas]);

  return (
    <form className="panel result-form" onSubmit={handleSubmit}>
      <header>
        <div>
          <h2>
            {report.number} · {patientName(patient)}
          </h2>
          <p>Referred by: {report.doctorSnapshot?.name || patient?.reference || "Self"}</p>
          {/* <p>{orderedRows.map((test) => test.name).join(", ")}</p> */}
          <p>
            {[
              ...new Set(
                (report.bookedServices || [])
                  .map((test) => test.name)
                  .filter(Boolean),
              ),
            ].join(", ")}
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {report.hasCustomItemOrder && (
            <span
              style={{
                fontSize: "11px",
                fontWeight: 650,
                color: "#15803d",
                background: "#dcfce7",
                padding: "3px 8px",
                borderRadius: "4px",
              }}
            >
              Custom Order Saved
            </span>
          )}
          <span className="status draft">Draft</span>
        </div>
      </header>
      {mappingMessage && <p role="status">{mappingMessage}</p>}
      {calculationMessage && <p role="status">{calculationMessage}</p>}
      {previewBody && previewError?.body === previewBody && (
        <p role="status">{previewError.message}</p>
      )}

      {/* Reorder Toolbar */}
      <div className="result-order-toolbar">
        <p className="reorder-instructions">
          <LuGripVertical /> Drag rows to change the investigation order in
          results and the report.
        </p>
        <div className="order-actions-group">
          {report.backendId && canApplyFormulas && (
            <button
              type="button"
              className="secondary result-apply-formulas"
              disabled={applyingFormulas || savingResults}
              aria-busy={applyingFormulas}
              onClick={applyFormulas}
            >
              {applyingFormulas
                ? <span className="result-apply-formulas-spinner" aria-hidden="true" />
                : <LuCalculator aria-hidden="true" />}
              {applyingFormulas ? "Applying formulas…" : "Apply approved formulas"}
            </button>
          )}
          {orderSuccess && (
            <span
              style={{ fontSize: "12px", color: "#15803d", fontWeight: 600 }}
            >
              <LuCheck
                style={{ verticalAlign: "middle", marginRight: "4px" }}
              />{" "}
              Order saved!
            </span>
          )}
          <button
            type="button"
            className={`save-order-btn ${isDirtyOrder ? "is-dirty" : ""}`}
            onClick={handleSaveOrder}
            disabled={savingOrder || (!isDirtyOrder && !orderError)}
            title={
              isDirtyOrder
                ? "Save changes to database"
                : "Order is currently saved"
            }
          >
            <LuSave />{" "}
            {savingOrder
              ? "Saving Order..."
              : isDirtyOrder
                ? "Save New Order"
                : "Order Saved"}
          </button>
        </div>
      </div>

      {orderError && (
        <div className="reorder-error-banner" role="alert">
          <span>
            <LuCircleAlert
              style={{ verticalAlign: "middle", marginRight: "6px" }}
            />
            {orderError}
          </span>
          <button
            type="button"
            className="reorder-retry-btn"
            onClick={handleSaveOrder}
          >
            Retry
          </button>
        </div>
      )}

      {orderSuccess && (
        <div className="reorder-success-banner" role="status">
          <LuCheck /> Investigation order updated successfully. This sequence
          will appear in Result Entry and the generated report / PDF.
        </div>
      )}

      <div className="table-scroll">
        <table className="app-table result-table">
          <thead>
            <tr>
              <th className="th-drag">Order</th>
              <th>Investigation</th>
              <th>Observed result</th>
              <th>Unit</th>
              <th>Reference range</th>
              <th>Remark</th>
            </tr>
          </thead>
          <tbody>
            {orderedRows.map((test, index) => {
              const rowKey = test.reportItemId || test.name;
              const calculationResult =
                localResults[rowKey] ||
                (previewBody
                  ? calculated?.body === previewBody
                    ? calculated.rows[rowKey]
                    : undefined
                  : savedRows[rowKey]);
              const awaitingPreview = Boolean(
                previewBody &&
                !calculationResult &&
                previewError?.body !== previewBody,
              );
              const pendingFormula =
                !test.formulaSnapshot && formulaPreviews[rowKey];
              const currentVals = valuesMap[rowKey] || {
                value: test.value ?? "",
                remark: test.remark || "",
              };
              const observed = test.formulaSnapshot
                ? (overrides[rowKey]?.value ??
                  calculationResult?.value ??
                  (previewBody ? "" : (test.value ?? "")))
                : currentVals.value;
              const fresh =
                clinicalRanges?.id === report.backendId
                  ? clinicalRanges?.items?.[rowKey]
                  : undefined;
              const gender = fresh ? clinicalRanges.gender : patient?.gender;
              const range = fresh?.rangeSnapshot ?? test.range;
              const needsReview =
                fresh?.referenceRangeReview ?? test.referenceRangeReview;
              const bounds = fresh
                ? fresh.referenceBounds
                : test.referenceBounds;
              const dropdownOptions =
                test.resultConfig?.control === "select"
                  ? (test.resultConfig.options || []).filter(
                      (option) => option.isActive,
                    )
                  : null;
              const flag = dropdownOptions
                ? ""
                : ["qualitative", "document", "multiline"].includes(
                      test.inputType,
                    ) && bounds
                  ? ""
                  : getResultFlag(
                      observed,
                      range,
                      fresh?.alertableSnapshot ?? test.alertable,
                      gender,
                      test.unit,
                      bounds,
                    );
              const presentation = abnormalPresentation(
                flag,
                fresh?.abnormalSettingsSnapshot ?? test.abnormalSettings,
                "showEntry",
              );
              const options = qualitativeOptions(range, test.inputType);
              const selectedLabel =
                dropdownOptions?.find(
                  (option) => option.value === currentVals.value,
                )?.label ?? currentVals.value;
              const positiveResult =
                String(selectedLabel).trim().toLowerCase() === "positive";
              const isDragging = dragIndex === index;
              const isOver = dragOverIndex === index;

              return (
                <tr
                  key={rowKey}
                  draggable
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragEnd={handleDragEnd}
                  onDrop={(e) => handleDrop(e, index)}
                  className={`result-row ${isDragging ? "is-dragging" : ""} ${
                    isOver ? "is-drag-over" : ""
                  }`}
                >
                  <td className="td-drag">
                    <div className="drag-cell-content">
                      <span
                        className="row-drag-handle"
                        title="Drag to reorder investigation"
                      >
                        <LuGripVertical />
                      </span>
                      <span className="row-order-badge">#{index + 1}</span>
                    </div>
                  </td>
                  <td>
                    <b>{test.name}</b>
                    {pendingFormula && !pendingFormula.canApply && (
                      <span className="result-formula-help result-formula-pending">
                        <button
                          type="button"
                          className="secondary"
                          tabIndex={-1}
                          aria-label={test.name + " formula configuration"}
                          aria-describedby={"formula-pending-" + rowKey}
                        >
                          <LuCalculator aria-hidden="true" />
                        </button>
                        <span
                          id={"formula-pending-" + rowKey}
                          className="result-formula-tooltip"
                        >
                          <strong>
                            {pendingFormula.definition?.name || test.name}
                          </strong>
                          {pendingFormula.definition?.expression && (
                            <code>{pendingFormula.definition.expression}</code>
                          )}
                          <span>{pendingFormula.assignmentMessage}</span>
                          {canOverride && (
                            <a
                              href={
                                "/formulas?" +
                                new URLSearchParams({
                                  formula: pendingFormula.formulaId,
                                  version: pendingFormula.version,
                                })
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Open configuration
                            </a>
                          )}
                        </span>
                      </span>
                    )}
                    {test.parentTestName && (
                      <small className="result-test-category">
                        Test: {test.parentTestName}
                      </small>
                    )}
                    {(() => {
                      const selectedTest = report.bookedServices?.find(
                        (service) =>
                          (test.bookedServiceId &&
                            service.serviceId === test.bookedServiceId) ||
                          (test.bookableTestId &&
                            service.bookableTestId === test.bookableTestId),
                      );

                      const testName =
                        selectedTest?.name || test.parentPanelName;

                      return testName ? (
                        <small className="result-test-category">
                          {testName}
                        </small>
                      ) : null;
                    })()}
                    {/* {test.parentPanelName && (
                      <span
                        style={{
                          display: 'inline-block',
                          marginLeft: '6px',
                          fontSize: '10px',
                          padding: '1px 5px',
                          borderRadius: '3px',
                          background: '#fff6e0',
                          color: '#a3303f',
                          fontWeight: 600,
                        }}
                      >
                        {test.parentPanelName}
                      </span>
                    )}
                    {test.category && (
                      <small className="result-test-category">
                        {test.category}
                      </small>
                    )} */}
                  </td>
                  <td>
                    <div
                      className={
                        presentation && !presentation.before
                          ? "result-observed-field result-observed-field-after"
                          : "result-observed-field"
                      }
                    >
                      {(presentation || flag === "A") && (
                        <strong
                          className={`result-range-flag result-range-flag-${flag}`}
                          style={presentation?.flagStyle}
                          title={
                            flag === "L"
                              ? "Low"
                              : flag === "H"
                                ? "High"
                                : "Abnormal"
                          }
                        >
                          {presentation?.label || flag}
                        </strong>
                      )}
                      {test.formulaSnapshot ? (
                        <div className="result-calculated-field">
                          <div className="result-formula-control">
                            <input
                              aria-label={test.name + " calculated result"}
                              readOnly
                              tabIndex={-1}
                              value={observed}
                            />
                            {test.formulaSnapshot.definition?.expression && (
                              <span className="result-formula-help">
                                <button
                                  type="button"
                                  className="secondary"
                                  tabIndex={-1}
                                  aria-label={test.name + " formula"}
                                  aria-describedby={"formula-" + rowKey}
                                >
                                  <LuCalculator aria-hidden="true" />
                                </button>
                                <span
                                  className="result-formula-tooltip"
                                  role="tooltip"
                                  id={"formula-" + rowKey}
                                >
                                  <strong>
                                    {test.formulaSnapshot.definition.name} · v
                                    {test.formulaSnapshot.version}
                                  </strong>
                                  <code>
                                    {test.formulaSnapshot.definition.expression}
                                  </code>
                                </span>
                              </span>
                            )}
                          </div>
                          <small>
                            {awaitingPreview
                              ? "Calculating result…"
                              : calculationResult?.calculation?.message ||
                                calculationResult?.calculation?.status ||
                                test.calculation?.status ||
                                "Calculated result"}
                          </small>
                          {canOverride && (
                            <ManualOverride
                              testName={test.name}
                              applied={Boolean(overrides[rowKey])}
                              disabled={savingResults || applyingFormulas}
                              onSet={(override) =>
                                setOverrides((rows) => ({
                                  ...rows,
                                  [rowKey]: override,
                                }))
                              }
                              onClear={() =>
                                setOverrides((rows) => {
                                  const next = { ...rows };
                                  delete next[rowKey];
                                  return next;
                                })
                              }
                            />
                          )}
                        </div>
                      ) : dropdownOptions ? (
                        <select
                          className={
                            positiveResult ? "positive-result" : undefined
                          }
                          aria-label={test.name + " result"}
                          value={currentVals.value}
                          onChange={(event) =>
                            updateFieldValue(
                              rowKey,
                              "value",
                              event.target.value,
                            )
                          }
                          required={!allowPartial && test.resultConfig.required}
                        >
                          <option value="">Select result</option>
                          {currentVals.value &&
                            !dropdownOptions.some(
                              (option) => option.value === currentVals.value,
                            ) && (
                              <option value={currentVals.value} disabled>
                                {currentVals.value}
                              </option>
                            )}
                          {dropdownOptions.map((option) => (
                            <option key={option.id} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      ) : test.testType === "document" ||
                        test.inputType === "multiline" ? (
                        <textarea
                          name={test.name}
                          value={currentVals.value}
                          rows={3}
                          onChange={(e) =>
                            updateFieldValue(rowKey, "value", e.target.value)
                          }
                          placeholder="Enter narrative findings..."
                          style={{
                            width: "100%",
                            fontSize: "12px",
                            padding: "6px",
                          }}
                          required={!allowPartial && !test.optional}
                        />
                      ) : options.length ? (
                        <select
                          className={
                            positiveResult ? "positive-result" : undefined
                          }
                          name={test.name}
                          aria-label={test.name + " result"}
                          value={currentVals.value}
                          onChange={(e) =>
                            updateFieldValue(rowKey, "value", e.target.value)
                          }
                          required={!allowPartial && !test.optional}
                        >
                          <option value="">Select result</option>
                          {currentVals.value &&
                            !options.includes(currentVals.value) && (
                              <option value={currentVals.value}>
                                {currentVals.value}
                              </option>
                            )}
                          {options.map((option) => (
                            <option key={option}>{option}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          name={test.name}
                          value={currentVals.value}
                          onChange={(e) =>
                            updateFieldValue(rowKey, "value", e.target.value)
                          }
                          placeholder="Enter result"
                          required={!allowPartial && !test.optional}
                        />
                      )}
                    </div>
                  </td>
                  <td>
                    <input
                      name={`${test.name}-unit`}
                      defaultValue={test.unit}
                      placeholder="Unit"
                      disabled
                      title="Unit is configured in test catalogue"
                    />
                  </td>
                  <td>
                    <input
                      name={`${test.name}-range`}
                      value={selectReferenceRange(range, gender)}
                      placeholder={
                        needsReview
                          ? "Review reference range"
                          : "Reference range"
                      }
                      disabled
                      title={
                        needsReview
                          ? "Reference range needs configuration review"
                          : "Reference range is configured in test catalogue"
                      }
                    />
                  </td>
                  <td>
                    <input
                      name={`${test.name}-remark`}
                      value={currentVals.remark}
                      onChange={(e) =>
                        updateFieldValue(rowKey, "remark", e.target.value)
                      }
                      placeholder="Optional remark"
                      tabIndex={-1}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <PatientInterpretationsPanel
        previewFirst
        isReviewPreselected={isReviewPreselected}
        report={report}
        interpretations={structuredInterpretations}
        externalSyncKey={structuredSyncKey}
        approvedTemplatesByTest={approvedTemplatesByTest}
        canSaveAsDefault={canOverride}
        onSaveAsDefault={handleSaveInterpretationAsDefault}
        disabled={savingResults || applyingFormulas}
        onChange={(nextList) => {
          structuredDirtyRef.current = true;
          setHasStructuredField(true);
          setStructuredInterpretations(nextList);
        }}
      />

      {/* <section className="panel result-interpretation">
        <label className="form-field">
          <span className="field-label">
            Report-level summary interpretation (plain text)
            <small aria-hidden="true">{interpretation.length} / 4000</small>
          </span>
          <textarea
            rows={4}
            maxLength={4000}
            placeholder="Add your interpretation of the patient’s results…"
            value={interpretation}
            onChange={(event) => {
              interpretationEdited.current = true;
              setInterpretation(event.target.value);
            }}
          />
        </label>
        {Object.values(clinicalRanges?.design?.tests ?? {}).some(
          (entry) => entry.interpretations?.length,
        ) && (
          <label className="form-field">
            <span className="field-label">
              Insert an approved interpretation
            </span>
            <select
              value=""
              onChange={(event) => {
                const text = event.target.value;
                if (!text) return;
                const next = [interpretation.trim(), text]
                  .filter(Boolean)
                  .join("\n");
                if (next.length > 4000) {
                  setCalculationMessage(
                    "The interpretation exceeds 4,000 characters.",
                  );
                  return;
                }
                interpretationEdited.current = true;
                setInterpretation(next);
              }}
            >
              <option value="">Select a preset</option>
              {[
                ...new Set(
                  Object.values(clinicalRanges.design.tests).flatMap(
                    (entry) => entry.interpretations ?? [],
                  ),
                ),
              ].map((text) => (
                <option key={text} value={text}>
                  {text.length > 100 ? text.slice(0, 100) + "?" : text}
                </option>
              ))}
            </select>
          </label>
        )}
      </section> */}
      <footer
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div
          style={{
            display: "flex",
            gap: "16px",
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "12px",
              fontWeight: 750,
              color: "#7b5d2a",
            }}
          >
            Reported on:{" "}
            <input
              name="reportedOn"
              defaultValue={report.reportedOn || date()}
              style={{
                width: "110px",
                padding: "6px 8px",
                borderRadius: "6px",
                border: "1px solid #ecddc3",
              }}
            />
          </label>
          <p style={{ margin: 0 }}>
            Verify observations, units, reference ranges and remarks before
            finalising.
          </p>
        </div>
        <div
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
            marginLeft: "auto",
          }}
        >
          {report.backendId && (
            <button
              type="button"
              className="secondary"
              disabled={savingResults || applyingFormulas}
              onClick={saveDraft}
            >
              {savingResults ? "Saving results…" : "Save draft results"}
            </button>
          )}
          <label className="partial-report-toggle">
            <input
              type="checkbox"
              role="switch"
              checked={allowPartial}
              onChange={(event) => setAllowPartial(event.target.checked)}
            />
            <span aria-hidden="true" />
            Allow partial report
          </label>
          <button type="submit" disabled={savingResults || applyingFormulas}>
            Finalise report
          </button>
        </div>
      </footer>
    </form>
  );
}
