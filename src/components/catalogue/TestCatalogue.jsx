import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useApp } from "../../context/AppContext";
import { api } from "../../api";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import CategoryNav from "./CategoryNav";
import CatalogueTable from "./CatalogueTable";
import TestView from "./TestView";
import TestEdit from "./TestEdit";
import Breadcrumbs from "./Breadcrumbs";
import ReorderModal from "./ReorderModal";
import { loadPrintCatalogue, renderPrintCatalogue } from "./cataloguePrint";
import "./TestCatalogue.css";

const SEARCH_DELAY_MS = 300;
const LIST_REQUEST_INTERVAL_MS = 250;

// URL Parser for nested catalogue routing
const parseCataloguePath = () => {
  const pathname = window.location.pathname;
  // Match patterns:
  // /test-catalogue/:category/:testId/edit
  // /test-catalogue/:category/new
  // /test-catalogue/:category/:testId
  // /test-catalogue/:category
  // /test-catalogue
  const segments = pathname
    .replace(/^\/test-catalogue\/?/, "")
    .split("/")
    .filter(Boolean);

  if (segments.length === 0) {
    return { mode: "list", category: "All", testId: null };
  }

  const category = decodeURIComponent(segments[0]);

  if (segments[1] === "new") {
    return { mode: "new", category, testId: null };
  }

  if (segments.length >= 2) {
    const testId = decodeURIComponent(segments[1]);
    const isEdit = segments[2] === "edit";
    return { mode: isEdit ? "edit" : "view", category, testId };
  }

  return { mode: "list", category, testId: null };
};

export default function TestCatalogue() {
  const { invalidateBookingCatalogue } = useApp();

  // Route state
  const [route, setRoute] = useState(parseCataloguePath);
  const [notice, setNotice] = useState("");
  const [printLoading, setPrintLoading] = useState(false);
  const [printError, setPrintError] = useState("");

  const handlePrint = async () => {
    setPrintError("");
    const preview = window.open("", "_blank");
    if (!preview) {
      setPrintError("Print preview was blocked. Allow pop-ups for this site and try again.");
      return;
    }

    setPrintLoading(true);
    try {
      preview.opener = null;
      preview.document.title = "SD-Test-Availability";
      preview.document.body.textContent = "Loading test catalogue…";
      const { categories, tests } = await loadPrintCatalogue(api);
      if (preview.closed) return;
      renderPrintCatalogue(preview.document, categories, tests);
      preview.focus();
      preview.print();
    } catch {
      preview.close();
      setPrintError("Could not prepare the latest test catalogue for printing. Please try again.");
    } finally {
      setPrintLoading(false);
    }
  };

  // Categories & Dynamic Counts
  const [categoriesData, setCategoriesData] = useState({
    categories: [],
    totals: {},
  });
  const [categoriesLoading, setCategoriesLoading] = useState(true);

  // Tests list state
  const [tests, setTests] = useState([]);
  const [testsLoading, setTestsLoading] = useState(true);
  const [testsError, setTestsError] = useState(false);
  const tableStart = useRef(null);
  const scrollAfterPageChange = useRef(false);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 25,
    total: 0,
    pages: 1,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const search = searchQuery.trim();
  const debouncedSearch = useDebouncedValue(search, SEARCH_DELAY_MS);
  const searchPending = search !== debouncedSearch;
  const [listRevision, setListRevision] = useState(0);
  const lastListRequestAt = useRef(-Infinity);
  const refreshTests = () => setListRevision((revision) => revision + 1);
  const [testTypeFilter, setTestTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pageSize, setPageSize] = useState(25);
  const [currentPage, setCurrentPage] = useState(1);

  // Modals
  const [showCategoryReorderModal, setShowCategoryReorderModal] =
    useState(false);

  // Synchronize route with browser history
  const navigateTo = useCallback((path) => {
    window.history.pushState({}, "", path);
    setRoute(parseCataloguePath());
  }, []);

  // Listen to popstate for browser Back / Forward buttons
  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseCataloguePath());
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Fetch categories & dynamic counts
  const fetchCategories = useCallback(async () => {
    try {
      setCategoriesLoading(true);
      const data = await api.getCatalogueCategories();
      setCategoriesData(data || { categories: [], totals: {} });
      setCategoriesLoading(false);
    } catch {
      setCategoriesLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const { mode, category } = route;

  useEffect(() => {
    if (mode !== "list" || searchPending) return;

    let current = true;
    setTestsLoading(true);
    setTestsError(false);
    const wait = Math.max(
      0,
      LIST_REQUEST_INTERVAL_MS -
        (performance.now() - lastListRequestAt.current),
    );
    const timer = setTimeout(async () => {
      lastListRequestAt.current = performance.now();
      const params = {
        page: currentPage,
        limit: pageSize,
        search: debouncedSearch,
        testType: testTypeFilter === "all" ? undefined : testTypeFilter,
        status: statusFilter === "all" ? undefined : statusFilter,
      };

      try {
        const response = await api.getCatalogueTests(category, params);
        if (!current) return;
        const rows = Array.isArray(response) ? response : response?.tests || [];
        setTests(rows);
        setPagination(
          response?.pagination || {
            page: currentPage,
            limit: pageSize,
            total: rows.length,
            pages: 1,
          },
        );
        if (scrollAfterPageChange.current) {
          scrollAfterPageChange.current = false;
          tableStart.current?.scrollIntoView({ block: "start" });
        }
      } catch {
        if (!current) return;
        setTestsError(true);
      } finally {
        if (current) setTestsLoading(false);
      }
    }, wait);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [
    mode,
    category,
    currentPage,
    pageSize,
    debouncedSearch,
    searchPending,
    testTypeFilter,
    statusFilter,
    listRevision,
  ]);

  // Reset pagination when category, search or filters change
  const handleCategorySelect = (cat) => {
    scrollAfterPageChange.current = false;
    setCurrentPage(1);
    setSearchQuery("");
    setTestTypeFilter("all");
    setStatusFilter("all");
    navigateTo(`/test-catalogue/${encodeURIComponent(cat)}`);
  };

  const handleSearchChange = (q) => {
    scrollAfterPageChange.current = false;
    setSearchQuery(q);
    setCurrentPage(1);
  };

  const handlePageSizeChange = (size) => {
    if (size === pageSize) return;
    scrollAfterPageChange.current = false;
    setTestsLoading(true);
    setPageSize(size);
    setCurrentPage(1);
  };

  const handlePageChange = (page) => {
    scrollAfterPageChange.current = true;
    setTestsLoading(true);
    if (page === currentPage) refreshTests();
    else setCurrentPage(page);
  };

  // Move test up / down within category (Level 2 Reordering)
  const handleMoveTest = async (index, delta) => {
    if (route.category === "All") return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= tests.length) return;

    const nextTests = [...tests];
    const temp = nextTests[index];
    nextTests[index] = nextTests[targetIndex];
    nextTests[targetIndex] = temp;

    setTests(nextTests);

    try {
      const orderedIds = nextTests.map((t) => t.id || t._id);
      await api.reorderCategoryTests(route.category, orderedIds);
      invalidateBookingCatalogue();
      setNotice("Test order updated successfully.");
      setTimeout(() => setNotice(""), 3000);
    } catch (err) {
      setNotice(err.message || "Failed to update test order.");
      refreshTests();
    }
  };

  // Save category reordering (Level 1 Reordering)
  const handleSaveCategoryOrder = async (orderedCategoryNames) => {
    await api.reorderCatalogueCategories(orderedCategoryNames);
    invalidateBookingCatalogue();
    await fetchCategories();
    setNotice("Category order updated successfully.");
    setTimeout(() => setNotice(""), 3000);
  };

  // Delete test
  const handleDeleteTest = async (test) => {
    const testName = test.name || "this test";
    if (
      !window.confirm(
        `Are you sure you want to remove "${testName}" from the catalogue?`,
      )
    ) {
      return;
    }

    try {
      await api.deleteCatalogueTest(test.id || test._id);
      invalidateBookingCatalogue();
      setNotice(`"${testName}" has been removed from catalogue.`);
      setTimeout(() => setNotice(""), 3000);
      fetchCategories();
      refreshTests();
    } catch (err) {
      alert(err.message || "Failed to remove test");
    }
  };

  // Build Breadcrumbs
  const breadcrumbs = useMemo(() => {
    const list = [{ label: "Test Catalogue", path: "/test-catalogue" }];

    if (route.category && route.category !== "All") {
      list.push({
        label: route.category,
        path: `/test-catalogue/${encodeURIComponent(route.category)}`,
      });
    }

    if (route.mode === "new") {
      list.push({ label: "New Test", path: "" });
    } else if (route.mode === "view" || route.mode === "edit") {
      const currentTest = tests.find(
        (t) => String(t.id || t._id) === String(route.testId),
      );
      const testName = currentTest?.name || "Test Details";
      list.push({
        label: testName,
        path: `/test-catalogue/${encodeURIComponent(route.category)}/${encodeURIComponent(route.testId)}`,
      });
      if (route.mode === "edit") {
        list.push({ label: "Edit", path: "" });
      }
    }

    return list;
  }, [route, tests]);

  return (
    <div className="catalogue-container page-container">
      {/* Top Header */}
      <header className="page-head catalogue-page-head">
        <div>
          <span className="eyebrow">TEST CATALOGUE</span>
        </div>
        <div className="catalogue-page-head-actions">
          <button
            type="button"
            className="secondary catalogue-print-button"
            disabled={printLoading}
            aria-busy={printLoading}
            onClick={handlePrint}
          >
            {printLoading ? "Loading test catalogue…" : "Print test availability / Save PDF"}
          </button>
        </div>
      </header>
      {printError && <div className="catalogue-error-banner" role="alert">{printError}</div>}

      {/* Breadcrumb Navigation */}
      <Breadcrumbs crumbs={breadcrumbs} onNavigate={navigateTo} />

      {/* Category Navigation Tabs (Phases 2 & 3) */}
      <CategoryNav
        categories={categoriesData.categories}
        totals={categoriesData.totals}
        selectedCategory={route.category || "All"}
        onSelectCategory={handleCategorySelect}
        onOpenCategoryReorder={() => setShowCategoryReorderModal(true)}
      />

      {notice && <div className="catalogue-notice-banner">{notice}</div>}

      {/* Dynamic Route View Switching (Phases 3, 4, 5, 6) */}
      {route.mode === "list" && (
        <section className="panel catalogue-main-panel">
          {testsError && !searchPending && (
            <div className="catalogue-error-banner" role="alert">
              Could not load catalogue tests.{" "}
              <button
                type="button"
                className="cat-page-btn"
                onClick={refreshTests}
              >
                Retry
              </button>
            </div>
          )}
          <CatalogueTable
            tableStart={tableStart}
            pagination={pagination}
            error={testsError}
            tests={tests}
            category={route.category || "All"}
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            testTypeFilter={testTypeFilter}
            onTestTypeFilterChange={(type) => {
              setTestTypeFilter(type);
              setCurrentPage(1);
            }}
            statusFilter={statusFilter}
            onStatusFilterChange={(status) => {
              setStatusFilter(status);
              setCurrentPage(1);
            }}
            pageSize={pageSize}
            onPageSizeChange={handlePageSizeChange}
            onPageChange={handlePageChange}
            loading={testsLoading || searchPending}
            onViewTest={(test) =>
              navigateTo(
                `/test-catalogue/${encodeURIComponent(test.category || route.category)}/${encodeURIComponent(test.id || test._id)}`,
              )
            }
            onEditTest={(test) =>
              navigateTo(
                `/test-catalogue/${encodeURIComponent(test.category || route.category)}/${encodeURIComponent(test.id || test._id)}/edit`,
              )
            }
            onDeleteTest={handleDeleteTest}
            onMoveUp={(index) => handleMoveTest(index, -1)}
            onMoveDown={(index) => handleMoveTest(index, 1)}
            onAddNewTest={() =>
              navigateTo(
                `/test-catalogue/${encodeURIComponent(route.category === "All" ? categoriesData.categories[0]?.name || "" : route.category)}/new`,
              )
            }
          />
        </section>
      )}

      {route.mode === "view" && route.testId && (
        <section className="panel catalogue-main-panel">
          <TestView
            testId={route.testId}
            category={route.category}
            onBack={() =>
              navigateTo(
                `/test-catalogue/${encodeURIComponent(route.category)}`,
              )
            }
            onEdit={() =>
              navigateTo(
                `/test-catalogue/${encodeURIComponent(route.category)}/${encodeURIComponent(route.testId)}/edit`,
              )
            }
            onEditParameter={() =>
              navigateTo(
                `/test-catalogue/${encodeURIComponent(route.category)}/${encodeURIComponent(route.testId)}/edit`,
              )
            }
            onReorderSuccess={invalidateBookingCatalogue}
            noticeMessage={notice}
          />
        </section>
      )}

      {(route.mode === "edit" || route.mode === "new") && (
        <section className="panel catalogue-main-panel">
          <TestEdit
            testId={route.testId}
            category={route.category}
            isNew={route.mode === "new"}
            onBack={() => {
              if (route.mode === "edit") {
                navigateTo(
                  `/test-catalogue/${encodeURIComponent(route.category)}/${encodeURIComponent(route.testId)}`,
                );
              } else {
                navigateTo(
                  `/test-catalogue/${encodeURIComponent(route.category)}`,
                );
              }
            }}
            onSaveSuccess={(savedTest, action) => {
              invalidateBookingCatalogue();
              fetchCategories();
              setNotice(
                `Test "${savedTest.name}" has been ${action} successfully.`,
              );
              setTimeout(() => setNotice(""), 3000);
              navigateTo(
                `/test-catalogue/${encodeURIComponent(savedTest.category || route.category)}/${encodeURIComponent(savedTest.id || savedTest._id)}`,
              );
            }}
          />
        </section>
      )}

      {/* Category Reorder Modal (Level 1 Reordering) */}
      {showCategoryReorderModal && (
        <ReorderModal
          title="Reorder Test Categories (Level 1)"
          items={categoriesData.categories.map((c) => ({
            id: c.name,
            name: c.name,
            order: c.order,
            count: c.catalogueTestCount,
          }))}
          onClose={() => setShowCategoryReorderModal(false)}
          onSave={handleSaveCategoryOrder}
        />
      )}
    </div>
  );
}
