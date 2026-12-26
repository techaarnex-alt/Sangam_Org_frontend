import React, { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import {
  LuArrowDown,
  LuArrowUp,
  LuCircleCheck,
  LuChevronLeft,
  LuChevronRight,
  LuEye,
  LuFileText,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuTrash2,
} from "react-icons/lu";
import { api } from "../../api";
import { publishClinicalConfigurationChange } from "../../utils/abnormalPresentation";
import { hasMeaningfulInterpretationContent } from "../../utils/sanitizeHtml";
import {
  buildTestDesignSettingsWithTemplates,
  createBlankInterpretationTemplate,
  extractTemplatesFromSettings,
} from "../../utils/interpretationTemplates";
import RichTextEditor from "../common/RichTextEditor";
import InterpretationContent from "../common/InterpretationContent";
import "./InterpretationSettings.css";

const TYPE_LABELS = {
  single_parameter: "Single Parameter",
  multi_parameter: "Multi-Parameter",
  panel: "Panel",
  document: "Document",
};

function formatTestType(test) {
  if (!test) return "Investigation";
  if (TYPE_LABELS[test.testType]) return TYPE_LABELS[test.testType];
  return (test.parameterCount || test.parameters?.length || 0) > 1
    ? "Multi-Parameter"
    : "Single Parameter";
}

function formatApprovalLabel(summaryItem) {
  if (!summaryItem) return "Not Configured";
  if (summaryItem.enabled === false) return "Disabled";
  if (summaryItem.hasDraft && summaryItem.approvedVersion) {
    return `Draft Pending (v${summaryItem.approvedVersion})`;
  }
  if (summaryItem.hasDraft) return "Draft Only";
  if (summaryItem.approvedVersion)
    return `Approved v${summaryItem.approvedVersion}`;
  return "Not Configured";
}

export default function InterpretationSettings() {
  const [categories, setCategories] = useState([]);
  const [tests, setTests] = useState([]);
  const [summaryMap, setSummaryMap] = useState({});
  const [loadingList, setLoadingList] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [listError, setListError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [pagePending, startPageTransition] = useTransition();
  const [pageDirection, setPageDirection] = useState(null);
  const appliedSearch = useDebouncedValue(searchQuery.trim().toLowerCase(), 250);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [configFilter, setConfigFilter] = useState("all"); // 'all' | 'configured' | 'unconfigured'
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const tableScrollRef = useRef(null);

  const [selectedTest, setSelectedTest] = useState(null);
  const [record, setRecord] = useState(null);
  const [baseSettings, setBaseSettings] = useState(null);
  const [enabled, setEnabled] = useState(true);
  const [templates, setTemplates] = useState([]);
  const [syncSeed, setSyncSeed] = useState(0);
  const [loadingRecord, setLoadingRecord] = useState(false);

  const [dirty, setDirty] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [showPreview, setShowPreview] = useState(false);

  async function loadCatalogueAndSummary() {
    setLoadingList(true);
    setListError("");
    try {
      const [catRes, testsRes, summaryRes] = await Promise.all([
        api.getCatalogueCategories(),
        api.getCatalogueTests("All", { limit: 0 }),
        api.getInterpretationDesignSummary(),
      ]);
      const catList = Array.isArray(catRes?.categories)
        ? catRes.categories
        : [];
      const testList = Array.isArray(testsRes?.tests)
        ? testsRes.tests
        : Array.isArray(testsRes)
          ? testsRes
          : [];
      const summaryItems = Array.isArray(summaryRes?.items)
        ? summaryRes.items
        : [];
      const map = {};
      for (const item of summaryItems) {
        map[String(item.testId)] = item;
      }
      setCategories(catList);
      setTests(testList);
      setSummaryMap(map);
    } catch (error) {
      setListError(
        error.message ||
          "Unable to load investigations and interpretation summary.",
      );
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    loadCatalogueAndSummary();
  }, []);

  async function refreshSummaryOnly() {
    setLoadingSummary(true);
    try {
      const summaryRes = await api.getInterpretationDesignSummary();
      const map = {};
      for (const item of summaryRes?.items || []) {
        map[String(item.testId)] = item;
      }
      setSummaryMap(map);
    } catch {
      // Non-fatal: full catalogue list remains intact.
    } finally {
      setLoadingSummary(false);
    }
  }

  function hydrateEditorFromRecord(data, testObj) {
    const activeConfig = data?.draft ?? data?.approved;
    const settings = activeConfig?.settings || {
      startNewPage: false,
      rows: null,
      fontSize: null,
      rowPadding: null,
      interpretations: [],
    };
    setRecord(data);
    setBaseSettings(settings);
    setEnabled(activeConfig?.enabled ?? true);
    const extracted = extractTemplatesFromSettings(settings);
    setTemplates(extracted);
    setSyncSeed((n) => n + 1);
    setDirty(false);
    setReason("");
    setNotice("");
    setErrorMessage("");
    setShowPreview(false);
    if (testObj) setSelectedTest(testObj);
  }

  async function selectInvestigation(
    testObj,
    { startWithBlankIfEmpty = false } = {},
  ) {
    if (
      dirty &&
      !window.confirm(
        "Discard unsaved interpretation edits for the current investigation?",
      )
    ) {
      return;
    }
    const tid = String(testObj.id || testObj._id);
    setSelectedTest(testObj);
    setLoadingRecord(true);
    setErrorMessage("");
    setNotice("");
    try {
      const data = await api.getReportDesign(tid);
      const activeConfig = data?.draft ?? data?.approved;
      const settings = activeConfig?.settings || {
        startNewPage: false,
        rows: null,
        fontSize: null,
        rowPadding: null,
        interpretations: [],
      };
      const extracted = extractTemplatesFromSettings(settings);
      setRecord(data);
      setBaseSettings(settings);
      setEnabled(activeConfig?.enabled ?? true);
      if (startWithBlankIfEmpty && extracted.length === 0) {
        setTemplates([createBlankInterpretationTemplate(0)]);
        setDirty(true);
      } else {
        setTemplates(extracted);
        setDirty(false);
      }
      setSyncSeed((n) => n + 1);
      setReason("");
      setShowPreview(false);
    } catch (error) {
      setErrorMessage(
        error.message || "Failed to load interpretation configuration.",
      );
    } finally {
      setLoadingRecord(false);
    }
  }

  const filteredTests = useMemo(() => {
    const q = appliedSearch;
    return tests.filter((t) => {
      const tid = String(t.id || t._id);
      const summary = summaryMap[tid];
      const count = summary?.templateCount || 0;
      if (
        categoryFilter !== "All" &&
        String(t.category || "").toLowerCase() !== categoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (configFilter === "configured" && count === 0) return false;
      if (configFilter === "unconfigured" && count > 0) return false;
      if (!q) return true;
      const haystack = [t.name, t.shortName, t.code, t.testCode, t.category]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [tests, summaryMap, appliedSearch, categoryFilter, configFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredTests.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const paginatedTests = filteredTests.slice(pageStart, pageStart + pageSize);

  useEffect(() => {
    setPage(1);
  }, [appliedSearch, categoryFilter, configFilter, pageSize]);

  useEffect(() => {
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
  }, [currentPage, appliedSearch, categoryFilter, configFilter, pageSize]);

  function updateTemplate(index, patch) {
    setTemplates((prev) =>
      prev.map((tpl, i) => (i === index ? { ...tpl, ...patch } : tpl)),
    );
    setDirty(true);
    setErrorMessage("");
    setNotice("");
  }

  function addTemplate() {
    if (templates.length >= 20) return;
    setTemplates((prev) => [
      ...prev,
      createBlankInterpretationTemplate(prev.length),
    ]);
    setDirty(true);
    setErrorMessage("");
  }

  function moveTemplate(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= templates.length) return;
    setTemplates((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy.map((t, i) => ({ ...t, order: i }));
    });
    setDirty(true);
  }

  function removeTemplate(index) {
    const target = templates[index];
    if (
      !window.confirm(
        `Remove interpretation "${target?.title || `#${index + 1}`}"?`,
      )
    )
      return;
    setTemplates((prev) =>
      prev.filter((_, i) => i !== index).map((t, i) => ({ ...t, order: i })),
    );
    setDirty(true);
    setErrorMessage("");
  }

  function validateTemplatesBeforeSave(list) {
    for (let i = 0; i < list.length; i += 1) {
      const tpl = list[i];
      if (!hasMeaningfulInterpretationContent(tpl.contentHtml)) {
        return `Interpretation #${i + 1} (${tpl.title || "Untitled"}) is empty. Add content or remove it before saving.`;
      }
    }
    return null;
  }

  async function saveDraftAction() {
    if (!selectedTest || !record) return;
    const validationErr = validateTemplatesBeforeSave(templates);
    if (validationErr) {
      setErrorMessage(validationErr);
      return;
    }
    const cleanReason = reason.trim().length >= 3
      ? reason.trim()
      : "Saved interpretation draft";
    setBusy(true);
    setErrorMessage("");
    setNotice("");
    try {
      const tid = String(selectedTest.id || selectedTest._id);
      const nextSettings = buildTestDesignSettingsWithTemplates(
        baseSettings,
        templates,
      );
      const updated = await api.saveReportDesign({
        testId: tid,
        revision: record.revision,
        reason: cleanReason,
        enabled,
        settings: nextSettings,
      });
      hydrateEditorFromRecord(updated, selectedTest);
      setNotice("Interpretation draft saved.");
      await refreshSummaryOnly();
    } catch (error) {
      setErrorMessage(error.details?.[0]?.message || error.message);
    } finally {
      setBusy(false);
    }
  }

  async function approveAndSaveAction() {
    if (!selectedTest || !record) return;
    if (dirty) {
      const validationErr = validateTemplatesBeforeSave(templates);
      if (validationErr) {
        setErrorMessage(validationErr);
        return;
      }
    }
    const customReason = reason.trim();
    const cleanReason = customReason.length >= 3 ? customReason : "Approved interpretation configuration";
    setBusy(true);
    setErrorMessage("");
    setNotice("");
    try {
      const tid = String(selectedTest.id || selectedTest._id);
      let workingRevision = record.revision;
      if (dirty || !record.draft) {
        const nextSettings = buildTestDesignSettingsWithTemplates(
          baseSettings,
          templates,
        );
        const drafted = await api.saveReportDesign({
          testId: tid,
          revision: workingRevision,
          reason: customReason.length >= 3 ? customReason : "Saved interpretation draft",
          enabled,
          settings: nextSettings,
        });
        workingRevision = drafted.revision;
        setRecord(drafted);
        setDirty(false);
      }
      const approved = await api.approveReportDesign({
        testId: tid,
        revision: workingRevision,
        reason: cleanReason,
      });
      hydrateEditorFromRecord(approved, selectedTest);
      publishClinicalConfigurationChange();
      setNotice(
        `Interpretation templates approved (v${approved.approved?.version || 1}).`,
      );
      await refreshSummaryOnly();
    } catch (error) {
      setErrorMessage(error.details?.[0]?.message || error.message);
    } finally {
      setBusy(false);
    }
  }

  async function discardDraftAction() {
    if (!selectedTest || !record?.draft) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      setErrorMessage(
        "Enter a change reason (minimum 3 characters) to discard the draft.",
      );
      return;
    }
    if (
      !window.confirm(
        "Discard the saved interpretation draft for this investigation?",
      )
    )
      return;
    setBusy(true);
    setErrorMessage("");
    try {
      const tid = String(selectedTest.id || selectedTest._id);
      const updated = await api.discardReportDesign({
        testId: tid,
        revision: record.revision,
        reason: cleanReason,
      });
      hydrateEditorFromRecord(updated, selectedTest);
      setNotice("Saved draft discarded.");
      await refreshSummaryOnly();
    } catch (error) {
      setErrorMessage(error.details?.[0]?.message || error.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeAllFromTableRow(testObj) {
    if (
      !window.confirm(
        `Remove all interpretation templates from "${testObj.name}"?`,
      )
    )
      return;
    const userReason = window.prompt(
      "Enter audit reason for removing interpretations (min 3 chars):",
      "Removed master interpretations",
    );
    if (!userReason || userReason.trim().length < 3) return;
    setBusy(true);
    setErrorMessage("");
    setNotice("");
    try {
      const tid = String(testObj.id || testObj._id);
      const current = await api.getReportDesign(tid);
      const activeSettings =
        current?.draft?.settings ?? current?.approved?.settings ?? {};
      const clearedSettings = buildTestDesignSettingsWithTemplates(
        activeSettings,
        [],
      );
      const drafted = await api.saveReportDesign({
        testId: tid,
        revision: current.revision,
        reason: userReason.trim(),
        enabled: current?.draft?.enabled ?? current?.approved?.enabled ?? true,
        settings: clearedSettings,
      });
      const approved = await api.approveReportDesign({
        testId: tid,
        revision: drafted.revision,
        reason: userReason.trim(),
      });
      publishClinicalConfigurationChange();
      if (selectedTest && String(selectedTest.id || selectedTest._id) === tid) {
        hydrateEditorFromRecord(approved, testObj);
      }
      setNotice(`Removed interpretations for ${testObj.name}.`);
      await refreshSummaryOnly();
    } catch (error) {
      setErrorMessage(error.message || "Unable to remove interpretations.");
    } finally {
      setBusy(false);
    }
  }

  async function restoreVersionAction(version) {
    if (!selectedTest || !record) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      setErrorMessage(
        "Enter a change reason (minimum 3 characters) before restoring a previous version.",
      );
      return;
    }
    if (
      !window.confirm(
        `Restore approved version v${version} as the active configuration?`,
      )
    )
      return;
    setBusy(true);
    setErrorMessage("");
    try {
      const tid = String(selectedTest.id || selectedTest._id);
      const restored = await api.restoreReportDesign({
        testId: tid,
        revision: record.revision,
        reason: cleanReason,
        version,
      });
      hydrateEditorFromRecord(restored, selectedTest);
      publishClinicalConfigurationChange();
      setNotice(`Restored approved version v${version}.`);
      await refreshSummaryOnly();
    } catch (error) {
      setErrorMessage(error.message || "Unable to restore version.");
    } finally {
      setBusy(false);
    }
  }

  const configuredCount = useMemo(
    () =>
      tests.filter(
        (t) => (summaryMap[String(t.id || t._id)]?.templateCount || 0) > 0,
      ).length,
    [tests, summaryMap],
  );

  return (
    <div className="interp-settings-page">
      <header className="interp-settings-header">
        <div>
          <span className="eyebrow">SYSTEM SETTINGS · CLINICAL MASTER</span>
          <h1>Interpretation Settings</h1>
          {/* <p className="interp-settings-subtitle">
            Configure reusable rich-text paragraphs, reference comments, and clinical tables for every investigation in your catalogue.
          </p> */}
        </div>
        <div className="interp-settings-metrics">
          <div className="interp-stat-pill" aria-busy={loadingList}>
            {loadingList
              ? <span className="interp-loading interp-page-spinner" role="status" aria-label="Loading investigation count" />
              : <strong>{listError ? "—" : tests.length}</strong>}
            <span>Investigations</span>
          </div>
          <div className="interp-stat-pill" aria-busy={loadingList || loadingSummary}>
            {loadingList || loadingSummary
              ? <span className="interp-loading interp-page-spinner" role="status" aria-label="Loading configured count" />
              : <strong>{listError ? "—" : configuredCount}</strong>}
            <span>Configured</span>
          </div>
          <button
            type="button"
            className="secondary interp-stat-pill interp-refresh"
            onClick={loadCatalogueAndSummary}
            disabled={loadingList}
          >
            <LuRefreshCw aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* Filter Bar */}
      <section
        className="interp-filter-bar panel"
        aria-label="Investigation filters"
      >
        <div className="interp-search-field">
          <LuSearch aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by investigation name, short name, or test code…"
            aria-label="Search investigations"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="All">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.id || cat.name} value={cat.name}>
              {cat.name}
            </option>
          ))}
        </select>

        <select
          value={configFilter}
          onChange={(e) => setConfigFilter(e.target.value)}
          aria-label="Filter by interpretation configuration"
        >
          <option value="all">All Investigations</option>
          <option value="configured">Configured Interpretations</option>
          <option value="unconfigured">Unconfigured Interpretations</option>
        </select>
      </section>

      {listError && (
        <div className="interp-alert interp-alert-error" role="alert">
          {listError}
        </div>
      )}

      {/* Investigations Table */}
      <section className="interp-table-card panel">
        <div className="interp-table-wrap" ref={tableScrollRef}>
          <table className="interp-master-table">
            <thead>
              <tr>
                <th>S.NO</th>
                <th>Investigation Name</th>
                <th>Category</th>
                <th>Type</th>
                <th>Interpretations</th>
                <th>Auto-Load Status</th>
                <th>Report Visibility</th>
                <th>Approval Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loadingList ? (
                <tr>
                  <td colSpan={9} className="interp-table-empty">
                    <span
                      className="interp-loading"
                      role="status"
                      aria-label="Loading catalogue investigations"
                    />
                  </td>
                </tr>
              ) : filteredTests.length === 0 ? (
                <tr>
                  <td colSpan={9} className="interp-table-empty">
                    No investigations match your current search or filter.
                  </td>
                </tr>
              ) : (
                paginatedTests.map((t, index) => {
                  const tid = String(t.id || t._id);
                  const sum = summaryMap[tid];
                  const count = sum?.templateCount || 0;
                  const isSelected =
                    selectedTest &&
                    String(selectedTest.id || selectedTest._id) === tid;
                  return (
                    <tr key={tid} className={isSelected ? "selected-row" : ""}>
                      <td>{pageStart + index + 1}</td>
                      <td>
                        <div className="interp-test-name">{t.name}</div>
                        {(t.shortName || t.code || t.testCode) && (
                          <div className="interp-test-meta">
                            {[t.shortName, t.code || t.testCode]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        )}
                      </td>
                      <td>{t.category}</td>
                      <td>{formatTestType(t)}</td>
                      <td>
                        <span
                          className={`interp-count-badge ${count > 0 ? "configured" : ""}`}
                        >
                          {count}
                        </span>
                      </td>
                      <td>
                        {count === 0
                          ? "—"
                          : sum?.hasLegacyOnly
                            ? "Legacy Preset"
                            : sum?.autoLoadCount > 0
                              ? `Auto-Load (${sum.autoLoadCount}/${count})`
                              : "Manual Only"}
                      </td>
                      <td>
                        {count === 0
                          ? "—"
                          : sum?.hasLegacyOnly
                            ? "Legacy"
                            : sum?.visibleCount > 0
                              ? `Shown (${sum.visibleCount}/${count})`
                              : "Hidden"}
                      </td>
                      <td>
                        <span
                          className={`interp-status-badge ${sum?.hasDraft ? "draft" : sum?.approvedVersion ? "approved" : "none"}`}
                        >
                          {formatApprovalLabel(sum)}
                        </span>
                      </td>
                      <td>
                        <div className="interp-row-actions">
                          <button
                            type="button"
                            className={count > 0 ? "secondary small interp-edit-btn" : "small"}
                            aria-label={count > 0 ? `Edit interpretation for ${t.name}` : undefined}
                            onClick={() =>
                              selectInvestigation(t, {
                                startWithBlankIfEmpty: count === 0,
                              })
                            }
                          >
                            {count > 0
                              ? "Edit"
                              : "Add Interpretation"}
                          </button>
                          {count > 0 && (
                            <button
                              type="button"
                              className="secondary small interp-danger-btn"
                              disabled={busy}
                              onClick={() => removeAllFromTableRow(t)}
                              title="Remove all interpretations for this investigation"
                              aria-label={`Remove interpretations for ${t.name}`}
                            >
                              <LuTrash2 />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {!loadingList && !listError && (
          <nav
            className="interp-pagination"
            aria-label="Investigation pagination"
          >
            <span role="status">
              {`Showing ${filteredTests.length ? pageStart + 1 : 0}–${Math.min(pageStart + pageSize, filteredTests.length)} of ${filteredTests.length} investigations`}
            </span>
            <div className="interp-pagination-controls">
              <label className="interp-page-size">
                Rows per page{" "}
                <select
                  value={pageSize}
                  onChange={(event) => setPageSize(Number(event.target.value))}
                >
                  {[25, 50, 100].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <div className="interp-page-navigation">
                <button
                  type="button"
                  className="secondary small"
                  aria-label="Previous page"
                  disabled={pagePending || currentPage === 1}
                  aria-busy={pagePending && pageDirection === "previous"}
                  onClick={() => {
                    setPageDirection("previous");
                    startPageTransition(() => setPage(currentPage - 1));
                  }}
                >
                  {pagePending && pageDirection === "previous"
                    ? <span className="interp-loading interp-page-spinner" aria-hidden="true" />
                    : <LuChevronLeft aria-hidden="true" />}
                </button>
                <span>
                  Page <strong>{currentPage}</strong> of {pageCount}
                </span>
                <button
                  type="button"
                  className="secondary small"
                  aria-label="Next page"
                  disabled={pagePending || currentPage === pageCount}
                  aria-busy={pagePending && pageDirection === "next"}
                  onClick={() => {
                    setPageDirection("next");
                    startPageTransition(() => setPage(currentPage + 1));
                  }}
                >
                  {pagePending && pageDirection === "next"
                    ? <span className="interp-loading interp-page-spinner" aria-hidden="true" />
                    : <LuChevronRight aria-hidden="true" />}
                </button>
              </div>
            </div>
          </nav>
        )}
      </section>

      {/* Selected Investigation Master Editor */}
      {selectedTest && (
        <section
          className="interp-editor-workspace panel"
          aria-label="Configure Investigation Interpretations"
        >
          <div className="interp-editor-head">
            <div>
              <span className="eyebrow">
                {selectedTest.category} · {formatTestType(selectedTest)}
              </span>
              <h2>{selectedTest.name}</h2>
              <p className="interp-editor-status">
                {record?.approved
                  ? `Approved v${record.approved.version}`
                  : "No approved configuration yet"}
                {record?.draft ? " · Unapproved Draft Saved" : ""}
                {dirty ? " · Unsaved Changes" : ""}
              </p>
            </div>
            <div className="interp-editor-head-actions">
              <button
                type="button"
                className="secondary small"
                disabled={templates.length === 0}
                onClick={() => setShowPreview((v) => !v)}
              >
                <LuEye /> {showPreview ? "Hide Preview" : "Preview"}
              </button>
              <button
                type="button"
                className="secondary small"
                disabled={busy || templates.length >= 20}
                onClick={addTemplate}
              >
                <LuPlus /> Add Another Interpretation
              </button>
            </div>
          </div>

          {loadingRecord ? (
            <div className="interp-loading-area">
              <span
                className="interp-loading"
                role="status"
                aria-label="Loading investigation configuration"
              />
            </div>
          ) : (
            <>
              <label className="interp-master-enable">
                <input
                  type="checkbox"
                  aria-describedby="interp-master-enable-help"
                  checked={enabled}
                  disabled={busy}
                  onChange={(e) => {
                    setEnabled(e.target.checked);
                    setDirty(true);
                  }}
                />
                <span>
                  <strong>
                    Enable interpretation & report design for this investigation
                  </strong>
                  <small id="interp-master-enable-help">
                    Master switch for this investigation’s templates and custom
                    report design. Changes take effect after Approve &amp; Save.
                  </small>
                </span>
              </label>

              {templates.length === 0 ? (
                <div className="interp-empty-templates">
                  <LuFileText size={28} />
                  <p>
                    No interpretation templates configured for{" "}
                    {selectedTest.name}.
                  </p>
                  <button type="button" onClick={addTemplate}>
                    <LuPlus /> Add Interpretation
                  </button>
                </div>
              ) : (
                <div className="interp-template-list">
                  {templates.map((tpl, idx) => (
                    <article key={tpl.id} className="interp-template-card">
                      <div className="interp-template-card-head">
                        <div className="interp-template-order-badge">
                          #{idx + 1}
                        </div>
                        <div className="interp-template-title-wrap">
                          <label htmlFor={`tpl-title-${tpl.id}`}>
                            Interpretation Heading
                          </label>
                          <input
                            id={`tpl-title-${tpl.id}`}
                            type="text"
                            maxLength={200}
                            value={tpl.title}
                            disabled={busy}
                            onChange={(e) =>
                              updateTemplate(idx, { title: e.target.value })
                            }
                            placeholder="e.g., Clinical Interpretation, Peripheral Blood Findings…"
                          />
                        </div>
                        <div className="interp-template-order-wrap">
                          <label htmlFor={`tpl-order-${tpl.id}`}>Order</label>
                          <div className="interp-order-controls">
                            <input
                              id={`tpl-order-${tpl.id}`}
                              type="number"
                              min={0}
                              max={99}
                              value={idx + 1}
                              readOnly
                              aria-label="Interpretation order"
                            />
                            <button
                              type="button"
                              className="secondary small"
                              disabled={busy || idx === 0}
                              onClick={() => moveTemplate(idx, -1)}
                              title="Move up"
                            >
                              <LuArrowUp />
                            </button>
                            <button
                              type="button"
                              className="secondary small"
                              disabled={busy || idx === templates.length - 1}
                              onClick={() => moveTemplate(idx, 1)}
                              title="Move down"
                            >
                              <LuArrowDown />
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="secondary small interp-danger-btn"
                          disabled={busy}
                          onClick={() => removeTemplate(idx)}
                          title="Remove this interpretation template"
                        >
                          <LuTrash2 /> Remove
                        </button>
                      </div>

                      <div className="interp-template-flags">
                        <label>
                          <input
                            type="checkbox"
                            checked={tpl.defaultVisible !== false}
                            disabled={busy}
                            onChange={(e) =>
                              updateTemplate(idx, {
                                defaultVisible: e.target.checked,
                              })
                            }
                          />
                          <span>Show in Report</span>
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={tpl.autoLoadOnBooking !== false}
                            disabled={busy}
                            onChange={(e) =>
                              updateTemplate(idx, {
                                autoLoadOnBooking: e.target.checked,
                              })
                            }
                          />
                          <span>Automatically Load on New Booking</span>
                        </label>
                      </div>

                      <RichTextEditor
                        value={tpl.contentHtml}
                        externalSyncKey={syncSeed}
                        disabled={busy}
                        onChange={(html) =>
                          updateTemplate(idx, { contentHtml: html })
                        }
                        ariaLabel={`${selectedTest.name} - ${tpl.title || `Interpretation ${idx + 1}`}`}
                      />
                    </article>
                  ))}
                </div>
              )}

              {showPreview && templates.length > 0 && (
                <section
                  className="interp-preview-box"
                  aria-label="Interpretation Report Preview"
                >
                  <div className="interp-preview-head">
                    <strong>
                      Report Rendering Preview ({selectedTest.name})
                    </strong>
                    <span>
                      Only templates checked &ldquo;Show in Report&rdquo; appear
                      on printed PDFs.
                    </span>
                  </div>
                  <div className="interp-preview-paper">
                    {templates.filter(
                      (t) =>
                        t.defaultVisible !== false &&
                        hasMeaningfulInterpretationContent(t.contentHtml),
                    ).length === 0 ? (
                      <p className="interp-preview-none">
                        No visible templates with content to render.
                      </p>
                    ) : (
                      templates
                        .filter((t) => t.defaultVisible !== false)
                        .map((tpl) => (
                          <InterpretationContent
                            key={tpl.id}
                            title={tpl.title}
                            contentHtml={tpl.contentHtml}
                            contentFormat={tpl.contentFormat}
                            asReportBlock
                          />
                        ))
                    )}
                  </div>
                </section>
              )}

              <div className="interp-approval-bar">
                <div className="interp-reason-field">
                  <label htmlFor="interp-change-reason">
                    Change / Approval Reason (optional when saving or approving)
                  </label>
                  <input
                    id="interp-change-reason"
                    type="text"
                    maxLength={500}
                    value={reason}
                    disabled={busy}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Add an audit note (at least 3 characters)"
                  />
                </div>
                <div className="interp-approval-actions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || !dirty}
                    onClick={saveDraftAction}
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={busy || (!dirty && !record?.draft)}
                    onClick={approveAndSaveAction}
                  >
                    <LuCircleCheck /> Approve & Save
                  </button>
                  {record?.draft && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={discardDraftAction}
                    >
                      Discard Draft
                    </button>
                  )}
                </div>
              </div>

              {errorMessage && (
                <div className="interp-alert interp-alert-error" role="alert">
                  {errorMessage}
                </div>
              )}
              {notice && (
                <div
                  className="interp-alert interp-alert-success"
                  role="status"
                >
                  {notice}
                </div>
              )}

              {record?.history?.length > 0 && (
                <details className="interp-history-details">
                  <summary>
                    Approval History ({record.history.length} versions)
                  </summary>
                  <div className="interp-history-list">
                    {record.history
                      .slice()
                      .reverse()
                      .map((entry) => (
                        <div
                          key={entry.version}
                          className="interp-history-item"
                        >
                          <div>
                            <strong>Version {entry.version}</strong> ·{" "}
                            {entry.reason}
                            <div className="interp-history-date">
                              {new Date(entry.at).toLocaleString()} ·{" "}
                              {entry.enabled ? "Enabled" : "Disabled"} ·{" "}
                              {entry.settings?.interpretationTemplates
                                ?.length ??
                                entry.settings?.interpretations?.length ??
                                0}{" "}
                              templates
                            </div>
                          </div>
                          <button
                            type="button"
                            className="secondary small"
                            disabled={busy}
                            onClick={() => restoreVersionAction(entry.version)}
                          >
                            Restore v{entry.version}
                          </button>
                        </div>
                      ))}
                  </div>
                </details>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
