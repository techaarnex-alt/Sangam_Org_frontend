import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LuCheck,
  LuCircleCheck,
  LuFileText,
  LuFilePlus2,
  LuPencil,
  LuPlus,
  LuSave,
  LuTrash2,
} from 'react-icons/lu';
import {
  computeInterpretationContentHash,
  hasMeaningfulInterpretationContent,
  sanitizeInterpretationHtml,
} from '../../utils/sanitizeHtml';
import RichTextEditor from './RichTextEditor';
import InterpretationContent from './InterpretationContent';
import './PatientInterpretationsPanel.css';

export function createInterpretationEntryId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `int-${crypto.randomUUID().slice(0, 14)}`;
  }
  return `int-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeServicesForInterpretations(report) {
  const services = Array.isArray(report?.bookedServices) ? report.bookedServices : [];
  if (services.length > 0) {
    return services.map((s) => ({
      serviceId: String(s.serviceId),
      bookableTestId: String(s.bookableTestId || s.serviceId),
      name: s.name || 'Booked Investigation',
    }));
  }
  const seen = new Map();
  for (const row of report?.tests || []) {
    const svcId = String(row.bookedServiceId || row.bookableTestId || row.reportItemId || '');
    if (!svcId || seen.has(svcId)) continue;
    seen.set(svcId, {
      serviceId: svcId,
      bookableTestId: String(row.bookableTestId || row.testId || svcId),
      name: row.parentPanelName || row.name || 'Investigation',
    });
  }
  return Array.from(seen.values());
}

export function isClinicalReviewValidForItem(item) {
  if (!item || item.clinicalReview?.reviewed !== true) return false;
  const currentHash = computeInterpretationContentHash({
    title: item.title || '',
    contentHtml: item.contentHtml || '',
  });
  return Boolean(item.clinicalReview.contentHash && item.clinicalReview.contentHash === currentHash);
}

export default function PatientInterpretationsPanel({
  report,
  interpretations = [],
  onChange,
  externalSyncKey = 0,
  approvedTemplatesByTest = {},
  canSaveAsDefault = false,
  onSaveAsDefault,
  disabled = false,
  heading = 'Investigation Interpretations',
  previewFirst = false,
  isReviewPreselected = () => false,
}) {
  const services = useMemo(() => normalizeServicesForInterpretations(report), [report]);
  const [defaultModalItem, setDefaultModalItem] = useState(null);
  const [defaultReason, setDefaultReason] = useState('');
  const [defaultAutoLoad, setDefaultAutoLoad] = useState(true);
  const [defaultVisible, setDefaultVisible] = useState(true);
  const [savingDefault, setSavingDefault] = useState(false);
  const [defaultError, setDefaultError] = useState('');
  const [defaultNotice, setDefaultNotice] = useState('');
  const [editingId, setEditingId] = useState(null);

  const updateList = (updater) => {
    const next = typeof updater === 'function' ? updater(interpretations) : updater;
    onChange(next.map((item, idx) => ({ ...item, order: idx })));
  };

  const addBlankForService = (service) => {
    const newEntry = {
      id: createInterpretationEntryId(),
      sourceTemplateId: null,
      sourceTemplateRevision: null,
      bookableTestId: service.bookableTestId,
      bookedServiceId: service.serviceId,
      testNameSnapshot: service.name,
      title: `${service.name} Interpretation`,
      contentHtml: '',
      contentFormat: 'html',
      visible: true,
      order: interpretations.length,
      clinicalReview: {
        reviewed: false,
        reviewedAt: null,
        contentHash: '',
      },
    };
    setEditingId(newEntry.id);
    updateList([...interpretations, newEntry]);
  };

  const insertApprovedTemplateForService = (service, templateId) => {
    const testTpl = approvedTemplatesByTest[String(service.bookableTestId)];
    const tpl = testTpl?.templates?.find((t) => String(t.id) === String(templateId));
    if (!tpl) return;
    const newEntry = {
      id: createInterpretationEntryId(),
      sourceTemplateId: tpl.id,
      sourceTemplateRevision: testTpl.revision ?? 1,
      bookableTestId: service.bookableTestId,
      bookedServiceId: service.serviceId,
      testNameSnapshot: service.name,
      title: tpl.title || `${service.name} Interpretation`,
      contentHtml: sanitizeInterpretationHtml(tpl.contentHtml),
      contentFormat: 'html',
      visible: tpl.defaultVisible !== false,
      order: interpretations.length,
      clinicalReview: {
        reviewed: false,
        reviewedAt: null,
        contentHash: '',
      },
    };
    updateList([...interpretations, newEntry]);
  };

  const updateItemContentOrTitle = (itemId, patch) => {
    updateList((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const nextTitle = patch.title !== undefined ? patch.title : item.title;
        const nextHtml = patch.contentHtml !== undefined ? patch.contentHtml : item.contentHtml;
        const nextHash = computeInterpretationContentHash({
          title: nextTitle,
          contentHtml: nextHtml,
        });
        const stillMatches =
          item.clinicalReview?.reviewed === true &&
          item.clinicalReview?.contentHash === nextHash;

        return {
          ...item,
          ...patch,
          reviewDefaultOff: item.reviewDefaultOff || patch.title !== undefined || patch.contentHtml !== undefined,
          clinicalReview: stillMatches
            ? item.clinicalReview
            : { reviewed: false, reviewedBy: null, reviewedByName: '', reviewedAt: null, contentHash: '' },
        };
      }),
    );
  };

  const toggleItemVisible = (itemId, visible) => {
    // Changing visibility never invalidates prior clinical review confirmation.
    updateList((prev) => prev.map((item) => (item.id === itemId ? { ...item, visible } : item)));
  };

  const toggleItemReviewed = (itemId, checked) => {
    updateList((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        if (!checked) {
          return {
            ...item,
            reviewDefaultOff: true,
            clinicalReview: { reviewed: false, reviewedBy: null, reviewedByName: '', reviewedAt: null, contentHash: '' },
          };
        }
        const contentHash = computeInterpretationContentHash({
          title: item.title || '',
          contentHtml: item.contentHtml || '',
        });
        return {
          ...item,
          clinicalReview: {
            reviewed: true,
            reviewedAt: new Date().toISOString(),
            contentHash,
          },
        };
      }),
    );
  };

  const removeItem = (item) => {
    if (!window.confirm(`Remove interpretation "${item.title || item.testNameSnapshot || 'Untitled'}" from this report?`)) {
      return;
    }
    updateList((prev) => prev.filter((x) => x.id !== item.id));
  };

  const openSaveDefaultModal = (item) => {
    setDefaultModalItem(item);
    setDefaultReason(`Updated default master interpretation for ${item.testNameSnapshot || 'investigation'}`);
    setDefaultAutoLoad(true);
    setDefaultVisible(item.visible !== false);
    setDefaultError('');
    setDefaultNotice('');
  };

  const handleConfirmSaveDefault = async (event) => {
    event.preventDefault();
    if (!defaultModalItem || !onSaveAsDefault) return;
    if (defaultReason.trim().length < 3) {
      setDefaultError('Enter an audit reason (min 3 characters).');
      return;
    }
    setSavingDefault(true);
    setDefaultError('');
    try {
      await onSaveAsDefault(defaultModalItem, {
        reason: defaultReason.trim(),
        autoLoadOnBooking: defaultAutoLoad,
        defaultVisible,
      });
      setDefaultNotice(`Saved & approved default master template for ${defaultModalItem.testNameSnapshot}.`);
      setDefaultModalItem(null);
    } catch (err) {
      setDefaultError(err.message || 'Unable to update master template.');
    } finally {
      setSavingDefault(false);
    }
  };

  if (services.length === 0 && interpretations.length === 0) return null;

  return (
    <section className="panel sangam-patient-interp-section" aria-label={heading}>
      <div className="sangam-patient-interp-top">
        <div>
          <h3 className="sangam-interp-icon-label">
            {previewFirst && <LuFileText aria-hidden="true" />}
            {heading}
          </h3>
          <p>
            Rich-text clinical comments, paragraphs, and formatted tables grouped by booked investigation. Visible interpretations require clinical review confirmation before finalizing.
          </p>
        </div>
        {defaultNotice && (
          <div className="sangam-patient-interp-notice" role="status">
            <span className="sangam-interp-icon-label">
              <LuCircleCheck aria-hidden="true" /> {defaultNotice}
            </span>
          </div>
        )}
      </div>

      <div className="sangam-service-interp-groups">
        {services.map((svc) => {
          const serviceItems = interpretations.filter(
            (item) => String(item.bookedServiceId) === String(svc.serviceId),
          );
          const approvedList = approvedTemplatesByTest[String(svc.bookableTestId)]?.templates || [];

          return (
            <div key={svc.serviceId} className="sangam-service-interp-group">
              <div className="sangam-service-interp-head">
                <div className="sangam-service-interp-title">
                  <strong>{svc.name} Interpretation</strong>
                  <span>{serviceItems.length} {serviceItems.length === 1 ? 'section' : 'sections'}</span>
                </div>
                <div className="sangam-service-interp-controls">
                  {approvedList.length > 0 && (
                    <select
                      className="sangam-insert-tpl-select"
                      aria-label={`Insert approved template for ${svc.name}`}
                      value=""
                      disabled={disabled || interpretations.length >= 40}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        insertApprovedTemplateForService(svc, e.target.value);
                      }}
                    >
                      <option value="">Insert Approved Template…</option>
                      {approvedList.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.title || 'Clinical Interpretation'}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className="secondary small"
                    disabled={disabled || interpretations.length >= 40}
                    onClick={() => addBlankForService(svc)}
                  >
                    <LuPlus /> Add Interpretation
                  </button>
                </div>
              </div>

              {serviceItems.length > 0 && (
                <div className="sangam-service-interp-cards">
                  {serviceItems.map((item) => {
                    const hasContent = hasMeaningfulInterpretationContent(item.contentHtml);
                    const reviewedOk = isClinicalReviewValidForItem(item);
                    const reviewPreselected = !reviewedOk && isReviewPreselected(item);
                    const isVisible = item.visible !== false;
                    const editing = !previewFirst || editingId === item.id;

                    return (
                      <article key={item.id} className="sangam-patient-interp-card">
                        <div className="sangam-patient-interp-card-head">
                          {editing ? <label className="sangam-interp-heading-field">
                            <span>Interpretation Heading</span>
                            <input
                              type="text"
                              maxLength={200}
                              value={item.title || ''}
                              disabled={disabled}
                              onChange={(e) =>
                                updateItemContentOrTitle(item.id, { title: e.target.value })
                              }
                              placeholder={`${svc.name} Interpretation`}
                            />
                          </label> : <strong className="sangam-interp-heading-field">{item.title || 'Interpretation'}</strong>}

                          {previewFirst && (
                            <button type="button" className="secondary small" disabled={disabled}
                              onClick={() => setEditingId(editing ? null : item.id)}>
                              <span className="sangam-interp-icon-label">
                                {editing ? <LuCheck aria-hidden="true" /> : <LuPencil aria-hidden="true" />}
                                {editing ? 'Done editing' : 'Edit'}
                              </span>
                            </button>
                          )}

                          <label className="sangam-interp-show-toggle">
                            <input
                              type="checkbox"
                              checked={isVisible}
                              disabled={disabled}
                              onChange={(e) => toggleItemVisible(item.id, e.target.checked)}
                            />
                            <span>Show in Report</span>
                          </label>

                          {canSaveAsDefault && onSaveAsDefault && item.bookableTestId && (
                            <button
                              type="button"
                              className="secondary small"
                              disabled={disabled || !hasContent}
                              onClick={() => openSaveDefaultModal(item)}
                              title="Update approved master template for future bookings"
                            >
                              <LuSave /> Save to Interpretation Settings
                            </button>
                          )}

                          <button
                            type="button"
                            className="secondary small sangam-interp-remove-btn"
                            disabled={disabled}
                            onClick={() => removeItem(item)}
                            title="Remove this interpretation from patient report"
                          >
                            <LuTrash2 /> Remove
                          </button>
                        </div>

                        {editing ? <RichTextEditor
                          value={item.contentHtml || ''}
                          externalSyncKey={externalSyncKey}
                          disabled={disabled}
                          minHeight={150}
                          onChange={(html) =>
                            updateItemContentOrTitle(item.id, { contentHtml: html })
                          }
                          ariaLabel={`${svc.name} - ${item.title || 'Interpretation'}`}
                        /> : hasContent ? (
                          <InterpretationContent contentHtml={item.contentHtml} contentFormat={item.contentFormat} />
                        ) : <p>No interpretation content yet.</p>}

                        <div className="sangam-interp-review-bar">
                          <label className={`sangam-interp-review-check ${reviewedOk ? 'confirmed' : ''}`}>
                            <input
                              type="checkbox"
                              checked={reviewedOk || reviewPreselected}
                              disabled={disabled || !hasContent}
                              onChange={(e) => toggleItemReviewed(item.id, e.target.checked)}
                            />
                            <span>I reviewed this interpretation for this patient.</span>
                          </label>
                          <div className="sangam-interp-review-meta">
                            {item.sourceTemplateId && (
                              <span className="sangam-interp-tpl-tag">
                                <LuFilePlus2 aria-hidden="true" /> Loaded from Template
                              </span>
                            )}
                            {!hasContent ? (
                              <span className="sangam-review-pill muted">Enter content to confirm review</span>
                            ) : !isVisible ? (
                              <span className="sangam-review-pill muted">Hidden from report</span>
                            ) : reviewedOk ? (
                              <span className="sangam-review-pill ok sangam-interp-icon-label">
                                {previewFirst && <LuCircleCheck aria-hidden="true" />}
                                Clinically Reviewed
                                {item.clinicalReview?.reviewedByName
                                  ? ` by ${item.clinicalReview.reviewedByName}`
                                  : ''}
                              </span>
                            ) : (
                              <span className="sangam-review-pill required">
                                {reviewPreselected ? 'Confirm on finalising' : 'Review required before finalising'}
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {defaultModalItem && createPortal(
        <div className="sangam-modal-backdrop" role="dialog" aria-modal="true" aria-label="Save Default Master Template">
          <form className="sangam-default-modal" onSubmit={(event) => {
            event.stopPropagation();
            handleConfirmSaveDefault(event);
          }}>
            <header className="sangam-default-head">
              <span className="sangam-default-head-icon"><LuSave aria-hidden="true" /></span>
              <div>
                <h3>Save to Interpretation Settings</h3>
                <p>Update the template for future <strong>{defaultModalItem.testNameSnapshot}</strong> bookings.</p>
              </div>
            </header>
            <div className="sangam-default-template">
              <span>Template heading</span>
              <strong>{defaultModalItem.title || 'Clinical Interpretation'}</strong>
            </div>
            <div className="sangam-default-flags" role="group" aria-label="Template defaults">
              <label>
                <input
                  type="checkbox"
                  checked={defaultVisible}
                  disabled={savingDefault}
                  onChange={(e) => setDefaultVisible(e.target.checked)}
                />
                <span>Show in Report by default</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={defaultAutoLoad}
                  disabled={savingDefault}
                  onChange={(e) => setDefaultAutoLoad(e.target.checked)}
                />
                <span>Automatically Load on New Booking</span>
              </label>
            </div>
            <label className="sangam-default-reason">
              <span>Approval reason</span>
              <textarea
                rows={2}
                minLength={3}
                maxLength={500}
                value={defaultReason}
                disabled={savingDefault}
                onChange={(e) => setDefaultReason(e.target.value)}
                required
              />
            </label>
            {defaultError && <p className="sangam-default-err" role="alert">{defaultError}</p>}
            <div className="sangam-default-actions">
              <button
                type="button"
                className="secondary"
                disabled={savingDefault}
                onClick={() => setDefaultModalItem(null)}
              >
                Cancel
              </button>
              <button type="submit" className="sangam-default-approve" disabled={savingDefault}
                aria-busy={savingDefault} aria-label={savingDefault ? 'Approving master template' : undefined}>
                <span className={savingDefault ? 'sangam-default-approve-hidden' : undefined}>
                  Confirm &amp; Approve Master
                </span>
                {savingDefault && (
                  <span className="sangam-default-approve-progress" aria-hidden="true">
                    <span className="sangam-default-approve-spinner" />
                    Saving template
                  </span>
                )}
              </button>
            </div>
          </form>
        </div>,
        document.body,
      )}
    </section>
  );
}
