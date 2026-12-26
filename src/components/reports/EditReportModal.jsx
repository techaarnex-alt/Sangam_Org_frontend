import React, { useState, useEffect, useRef } from "react";
import { useApp } from "../../context/AppContext";
import { SAMPLE_TYPES } from "../../constants";
import { patientName } from "../../utils/helpers";
import { LuSquarePen } from "react-icons/lu";
import "./EditReportModal.css";
import {
  confirmPartialReport,
  isFormulaInput,
} from "../common/confirmPartialReport";
import { api } from "../../api";
import PatientInterpretationsPanel, {
  isClinicalReviewValidForItem,
} from "../common/PatientInterpretationsPanel";
import {
  hasMeaningfulInterpretationContent,
  sanitizeInterpretationHtml,
} from "../../utils/sanitizeHtml";

export default function EditReportModal({ report, patient, isOpen, onClose }) {
  const { updateReport } = useApp();

  const [formData, setFormData] = useState({
    reason: "",
    interpretation: "",
    sampleType: "Blood",
    reportedOn: "",
    collectedOn: "",
    fee: 0,
    tests: [],
  });
  const [structuredInterpretations, setStructuredInterpretations] = useState(
    [],
  );
  const [hasStructuredField, setHasStructuredField] = useState(false);
  const [structuredDirty, setStructuredDirty] = useState(false);
  const [structuredSyncKey, setStructuredSyncKey] = useState(0);
  const [approvedTemplatesByTest, setApprovedTemplatesByTest] = useState({});

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (report) {
      setFormData({
        reason: "",
        interpretation: report.interpretation ?? "",
        sampleType: report.sampleType || "Blood",
        reportedOn: report.reportedOn || "",
        collectedOn: report.collectedOn || "",
        fee: report.fee !== undefined ? report.fee : 0,
        tests: (report.tests || []).map((t) => ({
          name: t.name || "",
          bookedServiceId: t.bookedServiceId || "",
          required: !t.optional || t.resultConfig?.required,
          formulaInput: isFormulaInput(t, report.tests),
          value: t.value ?? "",
          calculated: Boolean(
            t.formulaSnapshot || t.resultConfig?.control === "calculated",
          ),
          options: ["select", "radio", "multi-select"].includes(
            t.resultConfig?.control,
          )
            ? t.resultConfig.options.filter((option) => option.isActive)
            : null,
          multiple: t.resultConfig?.control === "multi-select",
          optionIds: t.selectedOptions?.length
            ? t.selectedOptions.map((option) => option.id)
            : (t.resultConfig?.options ?? [])
                .filter((option) => option.value === t.value)
                .map((option) => option.id),
          unit: t.unit || "",
          range: t.range || "",
          remark: t.remark || "",
          reportItemId: t.reportItemId || "",
        })),
      });
      const initialStructured = Array.isArray(report.interpretations)
        ? report.interpretations
        : [];
      setStructuredInterpretations(initialStructured);
      setHasStructuredField(Array.isArray(report.interpretations));
      setStructuredDirty(false);
      setStructuredSyncKey((n) => n + 1);
      setError("");
    }
  }, [report, isOpen]);

  useEffect(() => {
    if (!isOpen || !report) return undefined;
    const services = Array.isArray(report.bookedServices)
      ? report.bookedServices
      : [];
    const ids = [
      ...new Set(services.map((s) => s.bookableTestId).filter(Boolean)),
    ];
    if (!ids.length) return undefined;
    let active = true;
    api
      .getApprovedInterpretationTemplates(ids)
      .then((res) => {
        if (active && res?.templatesByTest)
          setApprovedTemplatesByTest(res.templatesByTest);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, report]);

  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [isOpen, report]);

  if (!isOpen || !report) return null;

  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleTestValueChange = (index, field, value) => {
    setFormData((prev) => {
      const nextTests = [...prev.tests];
      nextTests[index] = {
        ...nextTests[index],
        [field]: value,
        [field + "Changed"]: true,
      };
      return { ...prev, tests: nextTests };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const missing = formData.tests.filter(
      (t) =>
        (t.required || t.formulaInput) &&
        !t.calculated &&
        (t.options ? !t.optionIds.length : !String(t.value ?? "").trim()),
    );
    if (missing.length && !(await confirmPartialReport(missing))) return;

    const includeStructured = hasStructuredField || structuredDirty;
    if (includeStructured && structuredInterpretations.length > 0) {
      const filledServices = new Set(
        formData.tests
          .filter(
            (t) =>
              t.calculated ||
              (t.options
                ? t.optionIds.length > 0
                : String(t.value ?? "").trim()),
          )
          .map((t) => String(t.bookedServiceId || ""))
          .filter(Boolean),
      );
      const servicesWithItems = new Set(
        formData.tests
          .map((t) => String(t.bookedServiceId || ""))
          .filter(Boolean),
      );
      const isPartialSubmit = missing.length > 0;
      for (const item of structuredInterpretations) {
        if (item.visible === false) continue;
        if (!hasMeaningfulInterpretationContent(item.contentHtml)) continue;
        const svcId = String(item.bookedServiceId || "");
        const published =
          !isPartialSubmit ||
          filledServices.has(svcId) ||
          !servicesWithItems.has(svcId);
        if (!published) continue;
        if (!isClinicalReviewValidForItem(item)) {
          setError(
            `Confirm clinical review ("I reviewed this interpretation for this patient.") for "${item.title || item.testNameSnapshot || "Interpretation"}" before saving.`,
          );
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      await updateReport(report.id, {
        allowPartial: missing.length > 0,
        expectedVersion: report.version,
        reason: formData.reason.trim(),
        interpretation: formData.interpretation,
        ...(includeStructured
          ? {
              interpretations: structuredInterpretations.map((entry, idx) => ({
                id: entry.id,
                sourceTemplateId: entry.sourceTemplateId || null,
                sourceTemplateRevision: entry.sourceTemplateRevision ?? null,
                bookableTestId: entry.bookableTestId,
                bookedServiceId: entry.bookedServiceId,
                testNameSnapshot: entry.testNameSnapshot || "",
                title: String(entry.title ?? "").trim(),
                contentHtml: sanitizeInterpretationHtml(
                  entry.contentHtml || "",
                ),
                contentFormat: "html",
                visible: entry.visible !== false,
                order: idx,
                clinicalReview: entry.clinicalReview || {
                  reviewed: false,
                  contentHash: "",
                },
              })),
            }
          : {}),
        sampleType: formData.sampleType,
        reportedOn: formData.reportedOn.trim(),
        collectedOn: formData.collectedOn.trim(),
        ...(Number(formData.fee) !== Number(report.fee) && {
          fee: Number(formData.fee),
        }),
        items: formData.tests
          .filter(
            (t) => t.valueChanged || t.optionIdsChanged || t.remarkChanged,
          )
          .map((t) => ({
            reportItemId: t.reportItemId,
            ...(t.valueChanged && { value: t.value.trim() }),
            ...(t.optionIdsChanged && { optionIds: t.optionIds }),
            ...(t.remarkChanged && { remark: t.remark.trim() }),
          })),
      });
      onClose();
    } catch (err) {
      setError(err.message || "Failed to update report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="edit-report-modal"
      aria-labelledby="edit-report-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div>
        <header className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div className="modal-header-icon">
              <LuSquarePen size={20} color="#ffffff" />
            </div>
            <div>
              <span className="modal-eyebrow">UPDATE INVESTIGATION REPORT</span>
              <h2 id="edit-report-title">Edit Report: {report.number}</h2>
              <p className="modal-subtext">
                Patient: <b>{patientName(patient)}</b> ({report.patientId})
              </p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </header>

        <form onSubmit={handleSubmit} className="edit-report-form">
          <div className="form-grid edit-report-meta-grid">
            <label>
              Report number
              <input
                type="text"
                value={report.number}
                disabled
                className="input-disabled"
              />
            </label>

            <label>
              Reason for correction
              <input
                name="reason"
                required
                minLength={5}
                pattern=".*\S.{3,}\S.*"
                placeholder="Why is this report changing?"
                value={formData.reason}
                onChange={handleFieldChange}
              />
            </label>

            <label>
              Sample type
              <select
                name="sampleType"
                value={formData.sampleType}
                onChange={handleFieldChange}
              >
                {SAMPLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Reported on
              <input
                type="text"
                name="reportedOn"
                required
                value={formData.reportedOn}
                onChange={handleFieldChange}
                placeholder="DD/MM/YYYY"
              />
            </label>

            <label>
              Collected on
              <input
                type="text"
                name="collectedOn"
                value={formData.collectedOn}
                onChange={handleFieldChange}
                placeholder="DD/MM/YYYY"
              />
            </label>

            <label>
              Total Fee (₹)
              <input
                type="number"
                name="fee"
                required
                min="0"
                step="0.01"
                value={formData.fee}
                onChange={handleFieldChange}
              />
            </label>
          </div>

          <fieldset className="edit-report-items-section">
            <legend>
              Observed Investigation Results ({formData.tests.length} tests)
            </legend>
            <p
              className="field-help"
              style={{
                margin: "0 0 12px",
                fontSize: "12.5px",
                color: "#947f5b",
              }}
            >
              Modify observed test values and clinical remarks. Reference ranges
              and units are pulled from catalogue.
            </p>

            <div className="table-scroll">
              <table className="app-table edit-report-table">
                <thead>
                  <tr>
                    <th>Investigation</th>
                    <th>Observed result</th>
                    <th>Unit</th>
                    <th>Reference range</th>
                    <th>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {formData.tests.map((test, index) => (
                    <tr key={test.name || index}>
                      <td>
                        <b>{test.name}</b>
                      </td>
                      <td>
                        {test.options ? (
                          <select
                            aria-label={test.name + " result"}
                            multiple={test.multiple}
                            value={
                              test.multiple
                                ? test.optionIds
                                : (test.optionIds[0] ?? "")
                            }
                            onChange={(e) =>
                              handleTestValueChange(
                                index,
                                "optionIds",
                                Array.from(
                                  e.target.selectedOptions,
                                  (option) => option.value,
                                ).filter(Boolean),
                              )
                            }
                          >
                            {!test.multiple && (
                              <option value="">Select result</option>
                            )}
                            {test.options.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={test.value}
                            readOnly={test.calculated}
                            onChange={(e) =>
                              handleTestValueChange(
                                index,
                                "value",
                                e.target.value,
                              )
                            }
                            placeholder="Observed value"
                            className="report-val-input"
                          />
                        )}
                      </td>
                      <td>
                        <input
                          type="text"
                          value={test.unit}
                          disabled
                          className="input-disabled"
                          title="Unit is configured in catalogue"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={test.range}
                          disabled
                          className="input-disabled"
                          title="Reference range"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={test.remark}
                          onChange={(e) =>
                            handleTestValueChange(
                              index,
                              "remark",
                              e.target.value,
                            )
                          }
                          placeholder="Optional remark"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </fieldset>

          <PatientInterpretationsPanel
            report={report}
            interpretations={structuredInterpretations}
            externalSyncKey={structuredSyncKey}
            approvedTemplatesByTest={approvedTemplatesByTest}
            disabled={submitting}
            heading="Investigation Interpretations (Amend)"
            onChange={(nextList) => {
              setStructuredDirty(true);
              setHasStructuredField(true);
              setStructuredInterpretations(nextList);
            }}
          />

          <label className="edit-interpretation">
            Report-level summary interpretation (plain text)
            <textarea
              name="interpretation"
              rows={3}
              maxLength={4000}
              value={formData.interpretation}
              onChange={handleFieldChange}
            />
          </label>
          <footer className="modal-actions">
            {error && (
              <span role="alert" className="modal-error-banner">
                {error}
              </span>
            )}
            <button
              type="button"
              className="secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" disabled={submitting}>
              {submitting ? "Saving report..." : "Save & finalise"}
            </button>
          </footer>
        </form>
      </div>
    </dialog>
  );
}
