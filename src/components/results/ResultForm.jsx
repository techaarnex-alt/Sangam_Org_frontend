import React, { useState, useEffect, useRef } from 'react';
import {
  LuGripVertical,
  LuArrowUp,
  LuArrowDown,
  LuSave,
  LuCheck,
  LuCircleAlert,
  LuCalculator,
} from 'react-icons/lu';
import { patientName, date, sortTestsByCatalogueOrder } from '../../utils/helpers';
import { getResultFlag, qualitativeOptions } from '../../utils/referenceRange';
import { useApp } from '../../context/AppContext';
import { api } from '../../api';
import { resultObservation } from './resultObservation';

function ManualOverride({ testName, onSet, onClear, applied, disabled }) {
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const ready = Boolean(value.trim()) && reason.trim().length >= 5;

  return (
    <details className="result-manual-override">
      <summary>Manual override</summary>
      <div className="result-manual-override-fields" onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target.tagName === 'INPUT') event.preventDefault();
      }}>
        <label>
          Override value
          <input aria-label={testName + ' override value'} value={value} maxLength={100}
            disabled={disabled} onChange={(event) => setValue(event.target.value)} />
        </label>
        <label>
          Clinical reason (at least 5 characters)
          <textarea aria-label={testName + ' override reason'} value={reason} maxLength={1000}
            disabled={disabled} onChange={(event) => setReason(event.target.value)} />
        </label>
        <div className="result-manual-override-actions">
          <button type="button" className="secondary" disabled={!ready || disabled}
            onClick={() => onSet({ value: value.trim(), reason: reason.trim() })}>Set override</button>
          {applied && <button type="button" className="secondary" disabled={disabled} onClick={onClear}>
            Clear unsaved override
          </button>}
        </div>
      </div>
    </details>
  );
}

export default function ResultForm({ report, patient, onFinalise }) {
  const { testGroups, reorderReportTests, currentUser, setData } = useApp();
  const [calculated, setCalculated] = useState({});
  const [calculationMessage, setCalculationMessage] = useState('');
  const [overrides, setOverrides] = useState({});
  const [savingResults, setSavingResults] = useState(false);
  const [applyingFormulas, setApplyingFormulas] = useState(false);
  const [mappingMessage, setMappingMessage] = useState('');
  const [formulaPreviews, setFormulaPreviews] = useState({});
  const applyLatest = useRef(null);
  const canOverride = ['administrator', 'pathologist'].includes(currentUser?.role);
  const canApplyFormulas = canOverride || currentUser?.role === 'technician';

  // 1. Initial order:
  // If report has explicit custom order, preserve its saved displayOrder.
  // Otherwise, default strictly to Test Catalogue order.
  const [orderedRows, setOrderedRows] = useState(() => {
    const rawTests = report.tests || [];
    if (report.hasCustomItemOrder) {
      return [...rawTests].sort(
        (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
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
          (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
        )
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
        value: t.value || '',
        remark: t.remark || '',
      };
    });
    return initial;
  });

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
    if (!report.backendId || !report.tests.some((row) => row.formulaSnapshot)) return;
    let current = true;
    setCalculated({});
    setCalculationMessage('Calculating results…');
    const timer = setTimeout(async () => {
      try {
        const items = report.tests.filter((row) => row.reportItemId && !row.formulaSnapshot)
          .map((row) => resultObservation({ ...row, ...valuesMap[row.reportItemId] }));
        const preview = await api.previewResults(report.backendId, { items });
        if (current) {
          setCalculated(Object.fromEntries(preview.map((item) => [item._id, item])));
          setCalculationMessage('');
        }
      } catch (err) {
        if (current) setCalculationMessage(err.message);
      }
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [report.backendId, report.tests, valuesMap]);

  // Reorder & drag state
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [isDirtyOrder, setIsDirtyOrder] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderSuccess, setOrderSuccess] = useState(false);

  const moveRow = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= orderedRows.length) return;
    const next = [...orderedRows];
    const temp = next[index];
    next[index] = next[target];
    next[target] = temp;
    setOrderedRows(next);
    setIsDirtyOrder(true);
    setOrderError('');
    setOrderSuccess(false);
  };

  const handleDragStart = (e, index) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', String(index));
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
    setOrderError('');
    setOrderSuccess(false);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleSaveOrder = async () => {
    setSavingOrder(true);
    setOrderError('');
    setOrderSuccess(false);
    try {
      const orderedItemIds = orderedRows
        .map((t) => t.reportItemId)
        .filter(Boolean);

      if (orderedItemIds.length !== orderedRows.length) {
        throw new Error('Some investigations are missing report item IDs. Please save or refresh.');
      }

      await reorderReportTests(
        report.backendId || report.id || report.number,
        orderedItemIds
      );
      setSavingOrder(false);
      setIsDirtyOrder(false);
      setOrderSuccess(true);
      setTimeout(() => setOrderSuccess(false), 3500);
    } catch (err) {
      setSavingOrder(false);
      setOrderError(err.message || 'Failed to save investigation order. Please retry.');
    }
  };

  const observations = () => orderedRows.map((test) => {
      const key = test.reportItemId || test.name;
      const vals = valuesMap[key] || {};
      return {
        ...test,
        value: vals.value !== undefined ? vals.value : test.value || '',
        remark: vals.remark !== undefined ? vals.remark : test.remark || '',
        override: overrides[key],
      };
    });

  const saveDraft = async () => {
    setSavingResults(true);
    setCalculationMessage('');
    try {
      const result = await api.saveResults(report.backendId, { items: observations().map(resultObservation) });
      setCalculated(Object.fromEntries(result.items.map((item) => [item._id, item])));
      setOverrides({});
      setCalculationMessage('Draft results saved.');
    } catch (err) { setCalculationMessage(err.message); }
    finally { setSavingResults(false); }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const updatedReport = {
      ...report,
      tests: observations(),
    };
    onFinalise(updatedReport, event);
  };

  const applyFormulas = async () => {
    setApplyingFormulas(true);
    setMappingMessage('');
    try {
      const latest = await api.getReport(report.backendId);
      const result = await api.applyApprovedFormulas(report.backendId, { expectedVersion: latest.version });
      const items = new Map(result.items.map((row) => [String(row._id), row]));
      const added = report.tests.filter((test) =>
        !test.formulaSnapshot && items.get(String(test.reportItemId))?.formulaSnapshot).length;
      if (result.applied || added) {
        setData((data) => ({
          ...data,
          reports: data.reports.map((entry) => entry.id !== report.id ? entry : {
            ...entry,
            tests: entry.tests.map((test) => {
              const row = items.get(String(test.reportItemId));
              return row ? {
                ...test,
                formulaSnapshot: row.formulaSnapshot,
                resultConfig: row.resultConfig,
                calculation: row.calculation,
                optional: row.optional,
                unit: row.unitSnapshot ?? test.unit,
                range: row.rangeSnapshot ?? test.range,
                value: row.formulaSnapshot ? row.value : test.value,
              } : test;
            }),
          }),
        }));
      }
      setMappingMessage(added
        ? `Applied approved formulas to ${added} result fields.`
        : 'No new approved formulas matched eligible fields in this draft.');
    } catch (err) {
      setMappingMessage(err.message);
    } finally {
      setApplyingFormulas(false);
    }
  };

  useEffect(() => { applyLatest.current = applyFormulas; });
  useEffect(() => {
    if (!canApplyFormulas || !report.backendId) return;
    let current = true;
    api.getFormulaPreviews(report.backendId).then((previews) => {
      if (!current) return;
      setFormulaPreviews(previews);
      if (Object.values(previews).some((preview) => preview.canApply)) {
        applyLatest.current();
      }
    }).catch((error) => {
      if (current && error.code !== 'SESSION_CANCELLED') setMappingMessage(error.message);
    });
    return () => { current = false; };
  }, [report.backendId, canApplyFormulas]);

  return (
    <form className="panel result-form" onSubmit={handleSubmit}>
      <header>
        <div>
          <h2>
            {report.number} · {patientName(patient)}
          </h2>
          <p>{orderedRows.map((test) => test.name).join(', ')}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {report.hasCustomItemOrder && (
            <span
              style={{
                fontSize: '11px',
                fontWeight: 650,
                color: '#15803d',
                background: '#dcfce7',
                padding: '3px 8px',
                borderRadius: '4px',
              }}
            >
              Custom Order Saved
            </span>
          )}
          <span className="status draft">Draft</span>
        </div>
      </header>
      {report.backendId && <button type="button" className="secondary" disabled={savingResults || applyingFormulas} onClick={saveDraft}>
        {savingResults ? 'Saving results…' : 'Save draft results'}
      </button>}
      {report.backendId && canApplyFormulas && <button type="button" className="secondary"
        disabled={applyingFormulas || savingResults} onClick={applyFormulas}>
        {applyingFormulas ? 'Applying formulas…' : 'Apply approved formulas'}
      </button>}
      {mappingMessage && <p role="status">{mappingMessage}</p>}
      {calculationMessage && <p role="status">{calculationMessage}</p>}

      {/* Reorder Toolbar */}
      <div className="result-order-toolbar">
        <p className="reorder-instructions">
          <LuGripVertical /> Drag rows or use arrows to adjust investigation sequence for results and report.
        </p>
        <div className="order-actions-group">
          {orderSuccess && (
            <span style={{ fontSize: '12px', color: '#15803d', fontWeight: 600 }}>
              <LuCheck style={{ verticalAlign: 'middle', marginRight: '4px' }} /> Order saved!
            </span>
          )}
          <button
            type="button"
            className={`save-order-btn ${isDirtyOrder ? 'is-dirty' : ''}`}
            onClick={handleSaveOrder}
            disabled={savingOrder || (!isDirtyOrder && !orderError)}
            title={isDirtyOrder ? 'Save changes to database' : 'Order is currently saved'}
          >
            <LuSave /> {savingOrder ? 'Saving Order...' : isDirtyOrder ? 'Save New Order' : 'Order Saved'}
          </button>
        </div>
      </div>

      {orderError && (
        <div className="reorder-error-banner" role="alert">
          <span>
            <LuCircleAlert style={{ verticalAlign: 'middle', marginRight: '6px' }} />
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
          <LuCheck /> Investigation order updated successfully. This sequence will appear in Result Entry and the generated report / PDF.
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
              const pendingFormula = !test.formulaSnapshot && formulaPreviews[rowKey];
              const currentVals = valuesMap[rowKey] || {
                value: test.value || '',
                remark: test.remark || '',
              };
              const flag = getResultFlag(currentVals.value, test.range, test.alertable, patient?.gender);
              const options = qualitativeOptions(test.range, test.inputType);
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
                  className={`result-row ${isDragging ? 'is-dragging' : ''} ${
                    isOver ? 'is-drag-over' : ''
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
                      <div className="row-arrow-buttons">
                        <button
                          type="button"
                          className="row-arrow-btn"
                          disabled={index === 0}
                          onClick={() => moveRow(index, -1)}
                          title="Move up"
                        >
                          <LuArrowUp />
                        </button>
                        <button
                          type="button"
                          className="row-arrow-btn"
                          disabled={index === orderedRows.length - 1}
                          onClick={() => moveRow(index, 1)}
                          title="Move down"
                        >
                          <LuArrowDown />
                        </button>
                      </div>
                    </div>
                  </td>
                  <td>
                    <b>{test.name}</b>
                    {pendingFormula && !pendingFormula.canApply && (
                      <span className="result-formula-help result-formula-pending">
                        <button type="button" className="secondary" aria-label={test.name + ' formula configuration'}
                          aria-describedby={'formula-pending-' + rowKey}>
                          <LuCalculator aria-hidden="true" />
                        </button>
                        <span id={'formula-pending-' + rowKey} className="result-formula-tooltip">
                          <strong>{pendingFormula.definition?.name || test.name}</strong>
                          {pendingFormula.definition?.expression && <code>{pendingFormula.definition.expression}</code>}
                          <span>{pendingFormula.assignmentMessage}</span>
                          {canOverride && <a href={'/formulas?' + new URLSearchParams({
                            formula: pendingFormula.formulaId, version: pendingFormula.version,
                          })} target="_blank" rel="noopener noreferrer">Open configuration</a>}
                        </span>
                      </span>
                    )}
                    {test.parentTestName && <small className="result-test-category">Test: {test.parentTestName}</small>}
                    {test.parentPanelName && (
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
                    )}
                  </td>
                  <td>
                    <div className="result-observed-field">
                      {flag && (
                        <strong
                          className="result-range-flag"
                          title={flag === 'L' ? 'Low' : flag === 'H' ? 'High' : 'Abnormal'}
                        >
                          {flag}
                        </strong>
                      )}
                      {test.formulaSnapshot ? (
                        <div className="result-calculated-field">
                          <div className="result-formula-control">
                            <input aria-label={test.name + ' calculated result'} readOnly
                              value={overrides[rowKey]?.value ?? calculated[rowKey]?.value ?? test.value ?? ''} />
                            {test.formulaSnapshot.definition?.expression && (
                              <span className="result-formula-help">
                                <button type="button" className="secondary" aria-label={test.name + ' formula'}
                                  aria-describedby={'formula-' + rowKey}>
                                  <LuCalculator aria-hidden="true" />
                                </button>
                                <span className="result-formula-tooltip" role="tooltip" id={'formula-' + rowKey}>
                                  <strong>{test.formulaSnapshot.definition.name} · v{test.formulaSnapshot.version}</strong>
                                  <code>{test.formulaSnapshot.definition.expression}</code>
                                </span>
                              </span>
                            )}
                          </div>
                          <small>{calculated[rowKey]?.calculation?.message || calculated[rowKey]?.calculation?.status || test.calculation?.status || 'Calculated result'}</small>
                          {canOverride && <ManualOverride testName={test.name} applied={Boolean(overrides[rowKey])}
                            disabled={savingResults || applyingFormulas}
                            onSet={(override) => setOverrides((rows) => ({ ...rows, [rowKey]: override }))}
                            onClear={() => setOverrides((rows) => {
                              const next = { ...rows };
                              delete next[rowKey];
                              return next;
                            })} />}
                        </div>
                      ) : test.testType === 'document' || test.inputType === 'multiline' ? (
                        <textarea
                          name={test.name}
                          value={currentVals.value}
                          rows={3}
                          onChange={(e) =>
                            updateFieldValue(rowKey, 'value', e.target.value)
                          }
                          placeholder="Enter narrative findings..."
                          style={{ width: '100%', fontSize: '12px', padding: '6px' }}
                          required={!test.optional}
                        />
                      ) : options.length ? (
                        <select
                          name={test.name}
                          aria-label={test.name + ' result'}
                          value={currentVals.value}
                          onChange={(e) => updateFieldValue(rowKey, 'value', e.target.value)}
                          required={!test.optional}
                        >
                          <option value="">Select result</option>
                          {currentVals.value && !options.includes(currentVals.value) && (
                            <option value={currentVals.value}>{currentVals.value}</option>
                          )}
                          {options.map((option) => <option key={option}>{option}</option>)}
                        </select>
                      ) : (
                        <input
                          name={test.name}
                          value={currentVals.value}
                          onChange={(e) =>
                            updateFieldValue(rowKey, 'value', e.target.value)
                          }
                          placeholder="Enter result"
                          required={!test.optional}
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
                      defaultValue={test.range}
                      placeholder="Reference range"
                      disabled
                      title="Reference range is configured in test catalogue"
                    />
                  </td>
                  <td>
                    <input
                      name={`${test.name}-remark`}
                      value={currentVals.remark}
                      onChange={(e) =>
                        updateFieldValue(rowKey, 'remark', e.target.value)
                      }
                      placeholder="Optional remark"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <footer
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: '16px',
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              fontWeight: 750,
              color: '#7b5d2a',
            }}
          >
            Reported on:{' '}
            <input
              name="reportedOn"
              defaultValue={report.reportedOn || date()}
              style={{
                width: '110px',
                padding: '6px 8px',
                borderRadius: '6px',
                border: '1px solid #ecddc3',
              }}
            />
          </label>
          <p style={{ margin: 0 }}>
            Verify observations, units, reference ranges and remarks before
            finalising.
          </p>
        </div>
        <button type="submit" disabled={savingResults || applyingFormulas}>Finalise report</button>
      </footer>
    </form>
  );
}
