import { awaitReportFonts } from "../utils/awaitReportFonts";
import {
  confirmPartialReport,
  isFormulaInput,
} from "../components/common/confirmPartialReport";
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
} from "react";
import { api } from "../api";
import { resultObservation } from "../components/results/resultObservation";
import {
  subscribeSession,
  restoreSession,
  recordSessionActivity,
} from "../session";
import { DEFAULT_LAB_PROFILE } from "../constants";
import {
  normalise,
  normaliseDoctor,
  mergeDoctors,
  mergeCatalogue,
  catalogueDetails,
  patientName,
  date,
  isToday,
  makeId,
  printDocument,
} from "../utils/helpers";

const resourcesByView = {
  dashboard: ["patients", "reports"],
  patients: ["patients", "reports", "doctors"],
  patientrecord: ["patients", "reports"],
  newreport: ["patients", "reports", "doctors", "groups", "tests"],
  billing: ["patients", "reports"],
  results: ["patients", "reports", "groups"],
  reports: ["patients", "reports"],
  preview: ["patients", "reports", "groups"],
  invoice: ["patients", "reports"],
  doctors: ["doctors", "reports"],
  business: [],
};

const fetchResource = {
  patients: () => api.getPatients({ limit: 100 }),
  reports: () => api.getReports({ limit: 100 }),
  doctors: api.getDoctors,
  groups: api.getTestGroups,
  tests: () => api.getTests({ limit: 1500 }),
  user: api.getMe,
};

const DATA_FRESHNESS_MS = 30_000;

const labDetails = (lab) => ({
  ...DEFAULT_LAB_PROFILE,
  name: lab.name || DEFAULT_LAB_PROFILE.name,
  tagline: lab.tagline || DEFAULT_LAB_PROFILE.tagline,
  address: lab.address || DEFAULT_LAB_PROFILE.address,
  phones: lab.phones?.length ? lab.phones : DEFAULT_LAB_PROFILE.phones,
  email: lab.email || DEFAULT_LAB_PROFILE.email,
  certificateNumber:
    lab.medicalCertificate || DEFAULT_LAB_PROFILE.certificateNumber,
  registrationAuthority:
    lab.registrationDetails || DEFAULT_LAB_PROFILE.registrationAuthority,
  signatory: lab.signatory || DEFAULT_LAB_PROFILE.signatory,
  authorisedSignatory:
    lab.authorisedSignatory || DEFAULT_LAB_PROFILE.authorisedSignatory,
  labCode: lab.code,
});

export const AppContext = createContext(null);

export function AppProvider({ children }) {
  const getInitialView = () => {
    try {
      const pathname = window.location.pathname;
      const settingsPath = pathname.replace(/\/$/, "");
      if (
        [
          "/system-setting",
          "/system-setting/abnormal-results",
          "/system-setting/printer",
          "/system-setting/interpretations",
        ].includes(settingsPath)
      ) {
        return settingsPath.slice(1);
      }
      if (pathname === "/formulas") return "formulas";
      if (
        pathname.startsWith("/test-catalogue") ||
        pathname.startsWith("/tests")
      )
        return "tests";
      if (pathname.startsWith("/patients")) return "patients";
      if (pathname.startsWith("/billing")) return "billing";
      if (pathname.startsWith("/results")) return "results";
      if (pathname.startsWith("/reports")) return "reports";
      if (pathname.startsWith("/doctors")) return "doctors";
      if (pathname.startsWith("/business")) return "business";
      if (pathname.startsWith("/profile")) return "profile";
      if (pathname.startsWith("/setting")) return "setting";
      if (pathname.startsWith("/newreport")) return "newreport";
    } catch {}
    return "dashboard";
  };

  const [data, setData] = useState(() => normalise());
  const [view, setView] = useState(getInitialView);
  const [selectedId, setSelectedId] = useState(null);
  const [invoiceId, setInvoiceId] = useState(null);
  const [patientRecordId, setPatientRecordId] = useState(null);
  const [newReportPatientId, setNewReportPatientId] = useState("");
  const [newReportDoctorId, setNewReportDoctorId] = useState("");
  const [bookingFee, setBookingFee] = useState(0);
  const [bookingPickerKey, setBookingPickerKey] = useState(0);
  const [registrationGender, setRegistrationGender] = useState("");
  const [reportPrintMode, setReportPrintMode] = useState(null);
  const [reportPrintOption, setReportPrintOption] = useState("with");
  const [reportPdfMode, setReportPdfMode] = useState(null);
  const [isGeneratingReportPdf, setIsGeneratingReportPdf] = useState(false);
  const [patientSearch, setPatientSearch] = useState("");
  const registrationRef = useRef(null);
  const [notice, setNotice] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authMode, setAuthMode] = useState("login"); // 'login' | 'forgot' | 'reset'
  const [forgotIdentifier, setForgotIdentifier] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [resetOtp, setResetOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState("");
  const [authNoticeType, setAuthNoticeType] = useState("error");
  const [loginError, setLoginError] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("sangam-sidebar-collapsed") === "true";
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("sangam-sidebar-collapsed", String(next));
      } catch {}
      return next;
    });
  };

  const [loggedIn, setLoggedIn] = useState(false);
  const [sessionState, setSessionState] = useState({ status: "restoring" });
  const [workspaceKey, setWorkspaceKey] = useState(0);
  const hasWorkspace = useRef(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [labProfile, setLabProfile] = useState(DEFAULT_LAB_PROFILE);
  const [testGroups, setTestGroups] = useState([]);
  const [bookingTests, setBookingTests] = useState([]);
  const [resourceStatus, setResourceStatus] = useState({});
  const resourceRequests = useRef(new Map());
  const resourceLoadedAt = useRef(new Map());
  const sessionGeneration = useRef(0);

  useEffect(() => {
    const handlePopState = () => {
      const pathname = window.location.pathname;
      if (pathname === "/formulas" || pathname.startsWith("/system-setting")) {
        setView(getInitialView());
      } else if (
        pathname.startsWith("/test-catalogue") ||
        pathname.startsWith("/tests")
      ) {
        setView("tests");
      } else if (pathname.startsWith("/patients")) {
        setView("patients");
      } else if (pathname.startsWith("/billing")) {
        setView("billing");
      } else if (pathname.startsWith("/results")) {
        setView("results");
      } else if (pathname.startsWith("/reports")) {
        setView("reports");
      } else if (pathname.startsWith("/doctors")) {
        setView("doctors");
      } else if (pathname.startsWith("/business")) {
        setView("business");
      } else if (pathname.startsWith("/profile")) {
        setView("profile");
      } else if (pathname.startsWith("/setting")) {
        setView("setting");
      } else if (pathname.startsWith("/newreport")) {
        setView("newreport");
      } else if (pathname === "/" || pathname === "/dashboard") {
        setView("dashboard");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (newReportPatientId) {
      const patient = data.patients.find((p) => p.id === newReportPatientId);
      if (patient) {
        setNewReportDoctorId(patient.doctorId || "");
      }
    } else {
      setNewReportDoctorId("");
    }
  }, [newReportPatientId, data.patients]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      setNotice("");
    }, 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const activeGeneration = sessionGeneration.current;
  const save = (next) => {
    if (activeGeneration !== sessionGeneration.current) return;
    setData((current) =>
      normalise(typeof next === "function" ? next(current) : next),
    );
  };

  const applyResource = (key, value) => {
    if (key === "user") {
      setCurrentUser(value);
      if (value.laboratory) setLabProfile(labDetails(value.laboratory));
      return;
    }

    const fetchedPatients = key === "patients" ? value : null;
    const fetchedReports = key === "reports" ? value : null;
    const fetchedDoctors = key === "doctors" ? value : null;
    const fetchedGroups = key === "groups" ? value : null;
    const fetchedTests = key === "tests" ? value : null;

    if (fetchedGroups) {
      const processedGroups = fetchedGroups.map((g, idx) => ({
        id: g.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        backendId: g._id,
        name: g.name,
        order: g.order !== undefined ? g.order : idx + 1,
        description: g.description,
        category: g.category,
        catalogTests: Array.isArray(g.tests) ? g.tests : [],
        recordType: g.recordType || "catalog_category",
        tests:
          Array.isArray(g.tests) && g.tests.length
            ? g.tests
            : g.testNames && g.testNames.length
              ? g.testNames
              : Array.isArray(g.testIds)
                ? g.testIds.map((t) =>
                    typeof t === "object" && t ? t.name : t,
                  )
                : (g.tests || []).map((t) =>
                    typeof t === "object" && t ? t.name : t,
                  ),
        testObjects: Array.isArray(g.testIds) ? g.testIds : [],
        panels: Array.isArray(g.panels) ? g.panels : [],
        rawGroup: g,
      }));
      setTestGroups(processedGroups);
      return;
    }

    if (fetchedTests) setBookingTests(fetchedTests);

    setData((current) => {
      const next = { ...current };

      if (Array.isArray(fetchedPatients)) {
        next.patients = fetchedPatients.map((p) => ({
          id: p.patientNumber || p._id,
          backendId: p._id,
          title: p.title || "",
          name: p.name,
          age: p.age,
          ageUnit: p.ageUnit || "Years",
          gender: p.gender,
          mobile: p.mobile || "",
          email: p.email || "",
          aadhaar: p.aadhaar || "",
          patientHistory: p.patientHistory || "",
          onlineReportRequested: Boolean(p.onlineReportRequested),
          doctorId: p.doctorId?._id || p.doctorId || "",
          reference: p.doctorNameSnapshot || p.doctorId?.name || "Self",
          address: p.address || "",
          sampleType: p.sampleType || "Blood",
          registeredOn:
            p.registeredOn ||
            (p.createdAt
              ? new Intl.DateTimeFormat("en-IN", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                }).format(new Date(p.createdAt))
              : date()),
          collectedOn: p.collectedOn || "",
          createdAt: p.createdAt,
        }));
      }

      if (Array.isArray(fetchedReports)) {
        next.reports = fetchedReports.map((r) => {
          const existingLocal = (current.reports || []).find(
            (lr) =>
              lr.id === r._id ||
              lr.backendId === r._id ||
              lr.number === r.reportNumber,
          );
          const reportFee = Number(
            r.fee !== undefined ? r.fee : existingLocal?.fee || 0,
          );
          const reportDiscount = Number(
            r.discount !== undefined
              ? r.discount
              : existingLocal?.discount || 0,
          );
          const reportPaid = Number(
            r.paid !== undefined ? r.paid : existingLocal?.paid || 0,
          );
          const reportDue = Math.max(
            0,
            reportFee - reportDiscount - reportPaid,
          );
          return {
            id: r._id,
            backendId: r._id,
            number: r.reportNumber,
            patientId:
              r.patientSnapshot?.patientNumber ||
              r.patientId?._id ||
              r.patientId,
            status: r.status,
            version: r.version ?? 1,
            sampleType: r.sampleType,
            collectedOn: r.collectedOn,
            reportDesignSnapshot: r.reportDesignSnapshot,
            interpretation: r.interpretation ?? "",
            ...(r.interpretations !== undefined
              ? { interpretations: r.interpretations }
              : {}),
            patientSnapshot: r.patientSnapshot,
            doctorSnapshot: r.doctorSnapshot,
            createdOn: new Intl.DateTimeFormat("en-IN", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            }).format(new Date(r.createdAt)),
            registeredOn:
              r.registeredOn ||
              (r.createdAt
                ? new Intl.DateTimeFormat("en-IN", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                  }).format(new Date(r.createdAt))
                : date()),
            createdAt: r.createdAt,
            reportedOn: r.reportedOn || existingLocal?.reportedOn || "",
            finalisedAt: r.finalisedAt,
            fee: reportFee,
            discount: reportDiscount,
            paid: reportPaid,
            paymentMethod:
              r.paymentMethod || existingLocal?.paymentMethod || "Cash",
            paidOn: r.paidOn || existingLocal?.paidOn || "",
            isCollected: Boolean(
              r.isCollected ||
              existingLocal?.isCollected ||
              (reportPaid > 0 && reportDue === 0),
            ),
            doctorId: r.doctorId || "",
            doctorPercentage: r.doctorSnapshot?.referralPercentage || 0,
            testGroups: r.testGroupNames || [],
            bookedServices: r.bookedServices || [],
            finalResultIds: r.finalResultIds,
            isPartial: r.isPartial,
            invoice: r.invoice || null,
            hasCustomItemOrder: Boolean(r.hasCustomItemOrder),
            tests: (r.items || []).map((item) => ({
              name: item.testNameSnapshot,
              formulaSnapshot: item.formulaSnapshot,
              bookedServiceId: item.bookedServiceId,
              parentPanelName: item.parentPanelName,
              bookableTestId: item.bookableTestId,
              parameterDefId: item.parameterDefId,
              specimenContext: item.specimenContext,
              calculationOverride: item.calculationOverride,
              calculation: item.calculation,
              optional: item.optional,
              inputType: item.inputType,
              resultConfig: item.resultConfig,
              selectedOptions: item.selectedOptions,
              unit: item.unitSnapshot,
              range: item.rangeSnapshot,
              resultFlag:
                item.referenceRangeReview != null
                  ? (item.resultFlag ?? "")
                  : undefined,
              referenceBounds: item.referenceBounds,
              referenceRangeReview: item.referenceRangeReview,
              abnormalSettings: item.abnormalSettingsSnapshot,
              value: item.value ?? "",
              remark: item.remark || "",
              rate: item.rateSnapshot,
              alertable: item.alertableSnapshot,
              reportItemId: item._id,
              testId: item.testId,
              category: item.categorySnapshot || "",
              displayOrder:
                item.displayOrder !== undefined ? item.displayOrder : 0,
            })),
          };
        });
      }

      if (Array.isArray(fetchedDoctors)) {
        next.doctors = mergeDoctors(
          fetchedDoctors.map((d) => ({
            id: d._id,
            backendId: d._id,
            doctorCode: d.doctorCode,
            name: d.name,
            specialty: d.specialty || "",
            mobile: d.mobile || "",
            address: d.address || "",
            referralPercentage: d.referralPercentage || 0,
          })),
        );
      }

      if (fetchedTests) {
        next.tests = mergeCatalogue(
          fetchedTests.map((t) => ({
            id: t._id,
            backendId: t._id,
            code: t.code || t.testCode || "",
            name: t.name || t.investigation,
            investigation: t.investigation || t.name,
            category: t.category || "General",
            unit: t.unit || "",
            range: t.referenceRange || t.range || "",
            rate:
              t.rate !== undefined
                ? Number(t.rate)
                : Number(t.pricing?.mrp || t.pricing?.net || 0),
            alertable: t.alertable !== false,
            method: t.method || "",
            sampleInstructions: t.sampleInstructions || "",
          })),
        );
      }

      return next;
    });
  };

  const clearSessionData = () => {
    sessionGeneration.current += 1;
    resourceRequests.current.clear();
    resourceLoadedAt.current.clear();
    setResourceStatus({});
    setData(normalise());
    setCurrentUser(null);
    setLabProfile(DEFAULT_LAB_PROFILE);
    setTestGroups([]);
    setBookingTests([]);
    setSelectedId(null);
    setInvoiceId(null);
    setPatientRecordId(null);
    setNewReportPatientId("");
    setNewReportDoctorId("");
    setBookingFee(0);
    setPatientSearch("");
    setRegistrationGender("");
    setReportPrintMode(null);
    setReportPdfMode(null);
    setForgotIdentifier("");
    setMaskedEmail("");
    setResetOtp("");
    setNewPassword("");
    setConfirmPassword("");
    setAuthMode("login");
    setAuthNotice("");
    setNotice("");
    setWorkspaceKey((key) => key + 1);
    setLoggedIn(false);
    setView(getInitialView());
    hasWorkspace.current = false;
  };

  useEffect(() => {
    try {
      sessionStorage.removeItem("sangam-token");
      sessionStorage.removeItem("sangam-session");
    } catch {
      /* Older browser storage may be unavailable. */
    }
    const unsubscribe = subscribeSession((next) => {
      setSessionState(next);
      if (next.status === "active") {
        hasWorkspace.current = true;
        setCurrentUser(next.user);
        if (next.user.laboratory)
          setLabProfile(labDetails(next.user.laboratory));
        setLoggedIn(true);
      } else if (next.status === "signed-out" && hasWorkspace.current) {
        clearSessionData();
      }
    });
    restoreSession().catch(() => {});
    const events = ["pointerdown", "keydown", "touchstart", "wheel"];
    events.forEach((event) =>
      window.addEventListener(event, recordSessionActivity, { passive: true }),
    );
    return () => {
      unsubscribe();
      events.forEach((event) =>
        window.removeEventListener(event, recordSessionActivity),
      );
    };
  }, []);

  const stopRejectedWrite = (error) => {
    if (error.code === "SESSION_CANCELLED") return true;
    if (
      error.status === 401 ||
      error.status === 403 ||
      ["WRITE_OUTCOME_UNKNOWN", "DUPLICATE_REQUEST"].includes(error.code)
    ) {
      setNotice({
        type: "warning",
        title: "Change not confirmed",
        message: error.message,
      });
      return true;
    }
    return false;
  };

  const loadResource = (key, refresh = false) => {
    const pending = resourceRequests.current.get(key);
    if (pending) return pending;
    const loadedAt = resourceLoadedAt.current.get(key);
    if (
      !refresh &&
      loadedAt !== undefined &&
      Date.now() - loadedAt < DATA_FRESHNESS_MS
    )
      return;

    const generation = sessionGeneration.current;
    setResourceStatus((status) => ({ ...status, [key]: "loading" }));
    const request = fetchResource[key]()
      .then((value) => {
        if (generation !== sessionGeneration.current) return;
        if (key === "user" ? !value : !Array.isArray(value)) {
          throw new Error("Unexpected response from the server.");
        }
        applyResource(key, value);
        resourceLoadedAt.current.set(key, Date.now());
        setResourceStatus((status) => ({ ...status, [key]: "ready" }));
      })
      .catch((error) => {
        if (generation !== sessionGeneration.current) return;
        console.warn("Could not load " + key, error);
        setResourceStatus((status) => ({ ...status, [key]: "error" }));
      })
      .finally(() => {
        if (resourceRequests.current.get(key) === request) {
          resourceRequests.current.delete(key);
        }
      });
    resourceRequests.current.set(key, request);
    return request;
  };

  const viewResources = resourcesByView[view] || [];
  const requiredResources = currentUser
    ? viewResources
    : ["user", ...viewResources];
  const loadViewData = () =>
    requiredResources.forEach((key) => {
      // Refresh balances on billing entry, even when another view cached reports.
      loadResource(key, view === "billing" && key === "reports");
    });

  useEffect(() => {
    if (!loggedIn) return;
    loadViewData();
  }, [view, loggedIn, workspaceKey]);

  const viewDataError = requiredResources.some(
    (key) => resourceStatus[key] === "error",
  );
  const viewDataLoading = requiredResources.some(
    (key) => !resourceStatus[key] || resourceStatus[key] === "loading",
  );

  // Computed state
  const selected = data.reports.find((report) => report.id === selectedId);
  const selectedPatient =
    selected &&
    (data.patients.find((patient) => patient.id === selected.patientId) ||
      selected.patientSnapshot);
  const invoiceReport = data.reports.find((report) => report.id === invoiceId);
  const invoicePatient =
    invoiceReport &&
    data.patients.find((patient) => patient.id === invoiceReport.patientId);
  const recordPatient = data.patients.find(
    (patient) => patient.id === patientRecordId,
  );
  const finalReports = data.reports.filter(
    (report) => report.status === "Final",
  );
  const totalPatients = data.patients.length;
  const todayPatients = data.patients.filter((p) =>
    isToday(p.registeredOn || p.createdOn || p.createdAt),
  ).length;
  const todayBookings = data.reports.filter((r) =>
    isToday(r.registeredOn || r.createdOn || r.createdAt),
  ).length;
  const pendingReports = data.reports.filter(
    (report) => report.status === "Draft" || report.status === "Pending",
  ).length;
  const todayRevenue = data.reports.reduce((total, r) => {
    const paid = Number(r.paid || 0);
    if (paid <= 0) return total;
    const isPaidToday =
      isToday(r.paidOn) ||
      (!r.paidOn && isToday(r.registeredOn || r.createdOn || r.createdAt));
    return isPaidToday ? total + paid : total;
  }, 0);
  const todayRelease = data.reports.filter(
    (r) =>
      (r.status === "Final" || r.status === "Completed") &&
      isToday(r.createdOn || r.createdAt || r.registeredOn),
  ).length;
  const latestReport =
    data.reports && data.reports.length > 0 ? data.reports[0] : null;
  const latestPatient = latestReport
    ? data.patients.find((p) => p.id === latestReport.patientId)
    : null;
  const catalogue = data.tests;

  const chosenInvestigations = (form) => {
    const individuallySelected = form
      .getAll("tests")
      .map((t) => String(t).trim())
      .filter(Boolean);
    const bookableTestIds = form
      .getAll("bookableTestIds")
      .map((id) => String(id).trim())
      .filter(Boolean);
    const selectedGroupIds = form
      .getAll("testGroups")
      .map((g) => String(g).trim())
      .filter(Boolean);

    // ONLY expand genuine orderable panels (recordType === 'panel'), NEVER department categories!
    const panelTests = testGroups
      .filter(
        (group) =>
          group.recordType === "panel" &&
          (selectedGroupIds.includes(group.id) ||
            selectedGroupIds.includes(group.name)),
      )
      .flatMap((group) =>
        (group.tests || []).map((t) => (typeof t === "string" ? t : t.name)),
      );

    const allNames = Array.from(
      new Set([...individuallySelected, ...panelTests]),
    );
    const resolvedTests = [];
    const seen = new Set();

    // 1. Resolve by bookableTestIds if present
    for (const testId of bookableTestIds) {
      for (const group of testGroups) {
        const tests = Array.isArray(group.tests) ? group.tests : [];
        const match = tests.find((t) => t && String(t.id || t._id) === testId);
        if (match && typeof match === "object") {
          const key = (match.name || testId).toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            let rate =
              match.name && match.name.toLowerCase() === "hemoglobin"
                ? 500
                : Number(match.rate) || 0;
            if (!rate && match.parameters?.[0]?.rate)
              rate = Number(match.parameters[0].rate);
            if (!rate && match.pricing?.mrp) rate = Number(match.pricing.mrp);

            resolvedTests.push({
              id: String(match.id || match._id),
              name: match.name,
              code: match.code || "",
              category: group.name,
              categoryId: group.backendId || group._id,
              unit: match.unit || match.parameters?.[0]?.unit || "",
              range:
                match.referenceRange ||
                match.parameters?.[0]?.referenceRange ||
                "",
              rate,
              testType: match.testType || "single_parameter",
              parameters: Array.isArray(match.parameters)
                ? match.parameters
                : [],
            });
          }
        }
      }
    }

    // 2. Resolve remaining names
    for (const name of allNames) {
      const cleanLower = String(name || "")
        .trim()
        .toLowerCase();
      if (seen.has(cleanLower)) continue;
      seen.add(cleanLower);

      let found = false;
      for (const group of testGroups) {
        if (Array.isArray(group.tests)) {
          const matchedTest = group.tests.find((t) => {
            const tName =
              typeof t === "string" ? t : t?.name || t?.investigation;
            return (
              String(tName || "")
                .trim()
                .toLowerCase() === cleanLower
            );
          });
          if (matchedTest && typeof matchedTest === "object") {
            let rate =
              matchedTest.name &&
              matchedTest.name.toLowerCase() === "hemoglobin"
                ? 500
                : Number(matchedTest.rate) || 0;
            let unit = matchedTest.unit || "";
            let range = matchedTest.referenceRange || "";

            if (
              Array.isArray(matchedTest.parameters) &&
              matchedTest.parameters.length > 0
            ) {
              const pWithRate = matchedTest.parameters.find(
                (p) =>
                  p &&
                  p.rate !== undefined &&
                  p.rate !== null &&
                  Number(p.rate) > 0,
              );
              if (pWithRate) rate = Number(pWithRate.rate);
              else if (matchedTest.parameters[0]?.rate !== undefined)
                rate = Number(matchedTest.parameters[0].rate);

              if (!unit && matchedTest.parameters[0]?.unit)
                unit = matchedTest.parameters[0].unit;
              if (!range && matchedTest.parameters[0]?.referenceRange)
                range = matchedTest.parameters[0].referenceRange;
            }
            if (!rate && matchedTest.rate) rate = Number(matchedTest.rate);
            if (!rate && matchedTest.pricing?.mrp)
              rate = Number(matchedTest.pricing.mrp);

            resolvedTests.push({
              id: String(matchedTest._id || matchedTest.id || name),
              name: matchedTest.name || name,
              code: matchedTest.code || "",
              category: group.name,
              categoryId: group.backendId || group._id,
              unit,
              range,
              rate,
              testType: matchedTest.testType || "single_parameter",
              parameters: Array.isArray(matchedTest.parameters)
                ? matchedTest.parameters
                : [],
            });
            found = true;
            break;
          }
        }
      }

      if (!found) {
        const match =
          catalogue.find(
            (t) =>
              (t.name || t.investigation || "").trim().toLowerCase() ===
              cleanLower,
          ) ||
          testGroups
            .flatMap((group) => group.testObjects)
            .find((test) => test?.name?.trim().toLowerCase() === cleanLower);
        if (match) {
          resolvedTests.push({
            id: String(match.id || match._id || name),
            name: match.name || name,
            category: match.category || "General",
            unit: match.unit || "",
            range: match.range || match.referenceRange || "",
            rate:
              match.name && match.name.toLowerCase() === "hemoglobin"
                ? 500
                : Number(match.rate || 0),
          });
        } else {
          resolvedTests.push({
            id: name,
            name,
            rate: cleanLower === "hemoglobin" ? 500 : 0,
            unit: "",
            range: "",
          });
        }
      }
    }

    const genuinePanelIds = testGroups
      .filter(
        (g) =>
          g.recordType === "panel" &&
          (selectedGroupIds.includes(g.id) ||
            selectedGroupIds.includes(g.name)),
      )
      .map((g) => g.name);

    return {
      tests: resolvedTests,
      bookableTestIds: resolvedTests.map((t) => t.id).filter(Boolean),
      groups: genuinePanelIds,
    };
  };

  // A profile is billed once, but every one of its configured components is a
  // separately reportable result row. Keeping this expansion in the context
  // makes the registration and test-booking paths behave identically.
  const makeResultRows = (tests) =>
    tests.flatMap((test) => {
      const parameters = Array.isArray(test.parameters) ? test.parameters : [];
      if (!parameters.length) return [{ ...test, value: "" }];
      const profileLabel = test.code
        ? `${test.code} - ${test.name}`
        : test.name;
      return parameters.flatMap((parameter, index) => {
        const children = parameter.children || [];
        return (children.length ? children : [parameter]).map(
          (result, childIndex) => ({
            id: `${test.id || test.name}-parameter-${parameter._id || index + 1}-${result._id || childIndex + 1}`,
            reportItemId: `local-${test.id || test.name}-${parameter._id || index + 1}-${result._id || childIndex + 1}`,
            name: result.name,
            parentPanelName: profileLabel,
            parentTestName: children.length ? parameter.name : "",
            profileCode: test.code || "",
            category: test.category,
            unit: result.unit || "",
            range: result.referenceRange || result.range || "",
            referenceRange: result.referenceRange || result.range || "",
            inputType: result.inputType || "numeric",
            alertable: result.alertable !== false,
            rate: 0,
            value: result.defaultResult || "",
            remark: "",
          }),
        );
      });
    });

  const registerPatient = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const chosen = chosenInvestigations(form);
    const doctorId = String(form.get("doctorId") || "");
    const referringDoctor = data.doctors.find(
      (doctor) => doctor.id === doctorId || doctor.backendId === doctorId,
    );

    const title = String(form.get("title") || "");
    const rawName = String(form.get("name") || "").trim();
    const firstName = String(form.get("firstName") || "").trim();
    const lastName = String(form.get("lastName") || "").trim();
    const name = rawName || [firstName, lastName].filter(Boolean).join(" ");
    const age = Number(form.get("age"));
    const ageUnit = String(form.get("ageUnit") || "Years");
    const gender = String(form.get("gender") || "");
    const mobile = String(form.get("mobile") || "").trim();
    const email = String(form.get("email") || "").trim();
    const aadhaar = String(form.get("aadhaar") || "").trim();
    const patientHistory = String(form.get("patientHistory") || "").trim();
    const onlineReportRequested =
      form.get("onlineReportRequested") === "on" ||
      form.get("onlineReportRequested") === "true" ||
      Boolean(form.get("onlineReportRequested"));
    const address = String(form.get("address") || "").trim();
    const sampleType =
      String(form.get("sampleType") || "Blood").trim() || "Blood";
    const registeredOn =
      String(form.get("registeredOn") || date()).trim() || date();
    const collectedOn =
      String(form.get("collectedOn") || registeredOn).trim() || registeredOn;
    const reportedOn = String(form.get("reportedOn") || "").trim();
    const feeOverrideRaw = form.get("feeOverride");
    const feeOverride =
      feeOverrideRaw !== null && feeOverrideRaw !== ""
        ? Number(feeOverrideRaw)
        : null;
    const paidAmount = Number(form.get("paidAmount") || 0);

    let backendResult = null;
    let apiMsg = "";
    let apiErr = "";
    try {
      backendResult = await api.createPatient({
        title,
        name,
        age,
        ageUnit,
        gender,
        mobile,
        email,
        aadhaar,
        patientHistory,
        onlineReportRequested,
        address,
        sampleType,
        registeredOn,
        collectedOn,
        reportedOn,
        feeOverride: feeOverride !== null ? feeOverride : undefined,
        doctorId:
          referringDoctor?.backendId ||
          (referringDoctor?.id?.length === 24
            ? referringDoctor.id
            : doctorId && doctorId !== "Self"
              ? doctorId
              : undefined),
        tests: chosen.tests.map((t) => t.name),
        testGroups: chosen.groups,
      });
      if (backendResult) {
        apiMsg = backendResult._apiMessage || "Patient registered successfully";
      }
    } catch (err) {
      if (stopRejectedWrite(err)) return;
      console.warn("Backend registration fallback:", err);
      apiErr = err.message || "Server connection error";
    }

    const createdPatient = backendResult?.patient;
    const createdReport = backendResult?.report;

    const patient = {
      id: createdPatient?.patientNumber || makeId("SD", data.patients.length),
      backendId: createdPatient?._id,
      title,
      name,
      age,
      ageUnit,
      gender,
      mobile,
      email,
      aadhaar,
      patientHistory,
      onlineReportRequested,
      sampleType,
      registeredOn,
      collectedOn: createdPatient?.collectedOn || collectedOn,
      doctorId: referringDoctor?.id || "",
      reference: referringDoctor?.name || "Self",
      address,
    };

    const reportRows = makeResultRows(chosen.tests);

    const report = createdReport
      ? {
          id: createdReport._id,
          backendId: createdReport._id,
          number: createdReport.reportNumber,
          patientId: patient.id,
          sampleType,
          registeredOn: createdReport.registeredOn || registeredOn,
          collectedOn: createdReport.collectedOn || collectedOn,
          reportedOn: createdReport.reportedOn || reportedOn,
          status: createdReport.status || "Draft",
          reportDesignSnapshot: createdReport.reportDesignSnapshot,
          interpretation: createdReport.interpretation ?? "",
          ...(createdReport.interpretations !== undefined
            ? { interpretations: createdReport.interpretations }
            : {}),
          patientSnapshot: createdReport.patientSnapshot,
          doctorSnapshot: createdReport.doctorSnapshot,
          createdOn: registeredOn,
          fee: Number(createdReport.fee || 0),
          paid: Number(createdReport.paid || 0),
          doctorId: referringDoctor?.id || "",
          doctorPercentage: referringDoctor?.referralPercentage || 0,
          testGroups: chosen.groups,
          hasCustomItemOrder: Boolean(createdReport.hasCustomItemOrder),
          bookedServices: createdReport.bookedServices || [],
          tests: (createdReport.items || []).map((i) => ({
            name: i.testNameSnapshot,
            formulaSnapshot: i.formulaSnapshot,
            bookedServiceId: i.bookedServiceId,
            parentPanelName: i.parentPanelName,
            bookableTestId: i.bookableTestId,
            parameterDefId: i.parameterDefId,
            specimenContext: i.specimenContext,
            calculationOverride: i.calculationOverride,
            calculation: i.calculation,
            optional: i.optional,
            inputType: i.inputType,
            resultConfig: i.resultConfig,
            unit: i.unitSnapshot,
            range: i.rangeSnapshot,
            resultFlag:
              i.referenceRangeReview != null ? (i.resultFlag ?? "") : undefined,
            referenceBounds: i.referenceBounds,
            referenceRangeReview: i.referenceRangeReview,
            abnormalSettings: i.abnormalSettingsSnapshot,
            value: i.value ?? "",
            remark: i.remark || "",
            rate: i.rateSnapshot,
            alertable: i.alertableSnapshot,
            reportItemId: i._id,
            testId: i.testId,
            category: i.categorySnapshot || "",
            displayOrder: i.displayOrder !== undefined ? i.displayOrder : 0,
          })),
        }
      : chosen.tests.length > 0
        ? {
            id: crypto.randomUUID(),
            number: makeId("SD-R", data.reports.length),
            patientId: patient.id,
            sampleType,
            registeredOn,
            collectedOn,
            reportedOn,
            status: "Draft",
            createdOn: registeredOn,
            fee:
              feeOverride !== null
                ? feeOverride
                : chosen.tests.reduce(
                    (total, test) => total + Number(test.rate || 0),
                    0,
                  ),
            paid: paidAmount,
            doctorId: referringDoctor?.id || "",
            doctorPercentage: referringDoctor?.referralPercentage || 0,
            testGroups: chosen.groups,
            bookedServices: chosen.tests.map((t) => ({
              name: t.name,
              rateSnapshot: Number(
                t.rate || (t.name?.toLowerCase() === "hemoglobin" ? 500 : 0),
              ),
              testType: t.testType || "investigation",
            })),
            tests: reportRows,
          }
        : null;

    save((current) => ({
      ...current,
      patients: [patient, ...current.patients],
      reports: report ? [report, ...current.reports] : current.reports,
    }));
    formElement?.reset?.();
    setRegistrationGender("");
    setBookingPickerKey((key) => key + 1);

    if (backendResult) {
      setNotice({
        message: apiMsg || "Patient registered successfully",
        type: "success",
      });
    } else if (apiErr) {
      setNotice({
        message: apiErr,
        type: "warning",
      });
    } else {
      setNotice({
        message: "Patient registered successfully",
        type: "success",
      });
    }
    return backendResult
      ? {
          success: true,
          patient: { ...patient, ...createdPatient, id: patient.id },
        }
      : { success: true, patient };
  };

  const updatePatient = async (patientId, payload) => {
    const existing = data.patients.find(
      (p) => p.id === patientId || p.backendId === patientId,
    );
    const identifier = existing?.backendId || patientId;

    let backendResult = null;
    let apiMsg = "";
    let apiErr = "";

    try {
      backendResult = await api.updatePatient(identifier, payload);
      if (backendResult) {
        apiMsg = backendResult._apiMessage || "Patient updated successfully";
      }
    } catch (err) {
      if (stopRejectedWrite(err)) return;
      console.warn("Backend updatePatient fallback:", err);
      apiErr = err.message || "Server connection error";
    }

    const referringDoctor = data.doctors.find(
      (doc) =>
        doc.id === payload.doctorId || doc.backendId === payload.doctorId,
    );

    const updatedPatient = {
      ...existing,
      ...payload,
      id: existing?.id || patientId,
      backendId:
        existing?.backendId ||
        (backendResult?._id ? backendResult._id : undefined),
      title:
        payload.title !== undefined ? payload.title : existing?.title || "",
      name:
        payload.name !== undefined ? payload.name.trim() : existing?.name || "",
      age: payload.age !== undefined ? Number(payload.age) : existing?.age,
      ageUnit: payload.ageUnit || existing?.ageUnit || "Years",
      gender: payload.gender || existing?.gender || "",
      mobile:
        payload.mobile !== undefined
          ? payload.mobile.trim()
          : existing?.mobile || "",
      email:
        payload.email !== undefined
          ? payload.email.trim()
          : existing?.email || "",
      aadhaar:
        payload.aadhaar !== undefined
          ? payload.aadhaar.trim()
          : existing?.aadhaar || "",
      patientHistory:
        payload.patientHistory !== undefined
          ? payload.patientHistory.trim()
          : existing?.patientHistory || "",
      onlineReportRequested:
        payload.onlineReportRequested !== undefined
          ? Boolean(payload.onlineReportRequested)
          : existing?.onlineReportRequested || false,
      address:
        payload.address !== undefined
          ? payload.address.trim()
          : existing?.address || "",
      sampleType:
        payload.sampleType !== undefined
          ? payload.sampleType
          : existing?.sampleType || "Blood",
      registeredOn:
        payload.registeredOn !== undefined
          ? payload.registeredOn
          : existing?.registeredOn || "",
      doctorId: referringDoctor?.id || payload.doctorId || "",
      reference:
        referringDoctor?.name ||
        (payload.doctorId ? "Self" : existing?.reference || "Self"),
    };

    save((current) => ({
      ...current,
      patients: current.patients.map((p) =>
        p.id === updatedPatient.id ||
        (updatedPatient.backendId && p.backendId === updatedPatient.backendId)
          ? updatedPatient
          : p,
      ),
      reports: current.reports.map((r) =>
        r.patientId === updatedPatient.id
          ? {
              ...r,
              sampleType: updatedPatient.sampleType || r.sampleType,
            }
          : r,
      ),
    }));

    if (backendResult) {
      setNotice({
        message: apiMsg || "Patient details updated successfully",
        type: "success",
      });
    } else if (apiErr) {
      setNotice({
        message: `Saved locally: ${apiErr}`,
        type: "warning",
      });
    } else {
      setNotice({
        message: "Patient details updated successfully",
        type: "success",
      });
    }

    return updatedPatient;
  };

  const applySavedReport = (reportId, latest) => {
    save((current) => ({
      ...current,
      reports: current.reports.map((candidate) => {
        if (candidate.id !== reportId || candidate.version > latest.version)
          return candidate;
        const previous = new Map(
          candidate.tests.map((test) => [String(test.reportItemId), test]),
        );
        return {
          ...candidate,
          version: latest.version,
          status: latest.status,
          finalResultIds: latest.finalResultIds,
          isPartial: latest.isPartial,
          patientSnapshot: latest.patientSnapshot,
          doctorSnapshot: latest.doctorSnapshot,
          reportDesignSnapshot: latest.reportDesignSnapshot,
          interpretation: latest.interpretation ?? "",
          ...(latest.interpretations !== undefined
            ? { interpretations: latest.interpretations }
            : {}),
          bookedServices: latest.bookedServices ?? candidate.bookedServices,
          sampleType: latest.sampleType,
          reportedOn: latest.reportedOn,
          collectedOn: latest.collectedOn,
          finalisedAt: latest.finalisedAt,
          fee: latest.fee,
          discount: latest.discount,
          paid: latest.paid,
          invoice: latest.invoice ?? candidate.invoice,
          showFinalFlags: latest.showFinalFlags ?? candidate.showFinalFlags,
          tests: latest.items.map((row) => ({
            ...previous.get(String(row._id)),
            reportItemId: row._id,
            name: row.testNameSnapshot,
            bookedServiceId:
              row.bookedServiceId ??
              previous.get(String(row._id))?.bookedServiceId,
            bookableTestId:
              row.bookableTestId ??
              previous.get(String(row._id))?.bookableTestId,
            parentPanelName:
              row.parentPanelName ??
              previous.get(String(row._id))?.parentPanelName,
            value: row.value ?? "",
            remark: row.remark ?? "",
            unit: row.unitSnapshot,
            range: row.rangeSnapshot,
            resultFlag: row.resultFlag ?? "",
            referenceBounds: row.referenceBounds,
            referenceRangeReview: row.referenceRangeReview,
            abnormalSettings: row.abnormalSettingsSnapshot,
            calculation: row.calculation,
            formulaSnapshot: row.formulaSnapshot,
            resultConfig: row.resultConfig,
            selectedOptions: row.selectedOptions,
            inputType: row.inputType,
          })),
        };
      }),
    }));
  };

  const updateReport = async (reportId, payload) => {
    const report = data.reports.find((r) => r.id === reportId);
    if (!report?.backendId)
      throw new Error("Reload the report before editing.");
    const saved = await api.amendReport(report.backendId, payload);
    applySavedReport(reportId, saved);
    setNotice({ message: "Report updated and finalised", type: "success" });
    openReport(report);
  };

  const finalise = async (report, event, allowPartial = false) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const customReportedOn =
      String(values.get("reportedOn") || date()).trim() || date();
    const tests = report.tests;
    const missing = tests.filter(
      (test) =>
        !test.formulaSnapshot &&
        !String(test.value ?? "").trim() &&
        (!test.optional ||
          test.resultConfig?.required ||
          (allowPartial && isFormulaInput(test, tests))),
    );
    if (missing.length && !allowPartial) {
      setNotice("Enter every required observed value before finalising.");
      return;
    }

    if (missing.length && !(await confirmPartialReport(missing))) return;
    const targetId =
      report.backendId || (report.id?.length === 24 ? report.id : null);
    if (!targetId) {
      setNotice({
        message:
          "This report is not linked to the server. Refresh the booking and try again.",
        type: "error",
      });
      return;
    }

    let savedReport;
    try {
      const resultsPayload = tests.map(resultObservation);
      savedReport = await api.finalizeReport(targetId, {
        allowPartial: allowPartial && missing.length > 0,
        items: resultsPayload,
        reportedOn: customReportedOn,
        interpretation: report.interpretation,
        ...(report.interpretations !== undefined
          ? { interpretations: report.interpretations }
          : {}),
      });
    } catch (err) {
      setNotice({
        message:
          err.message ||
          "Unable to finalise the report. No changes were saved.",
        type: "error",
      });
      return;
    }

    const updated = {
      ...report,
      status: "Final",
      version: savedReport.version,
      finalResultIds: savedReport.finalResultIds,
      isPartial: savedReport.isPartial,
      patientSnapshot: savedReport.patientSnapshot,
      doctorSnapshot: savedReport.doctorSnapshot,
      reportDesignSnapshot: savedReport.reportDesignSnapshot,
      interpretation: savedReport.interpretation,
      ...(savedReport.interpretations !== undefined
        ? { interpretations: savedReport.interpretations }
        : {}),
      reportedOn: savedReport.reportedOn || customReportedOn,
      finalisedAt: savedReport.finalisedAt,
      tests: tests.map((test) => {
        const item = savedReport.items?.find(
          (row) => String(row._id) === String(test.reportItemId),
        );
        return item
          ? {
              ...test,
              value: item.value,
              remark: item.remark,
              selectedOptions: item.selectedOptions,
              calculation: item.calculation,
              range: item.rangeSnapshot,
              resultFlag: item.resultFlag ?? "",
              referenceBounds: item.referenceBounds,
              referenceRangeReview: item.referenceRangeReview,
              abnormalSettings: item.abnormalSettingsSnapshot,
            }
          : test;
      }),
    };
    save((current) => ({
      ...current,
      reports: current.reports.map((item) =>
        item.id === report.id ? updated : item,
      ),
    }));
    setSelectedId(updated.id);
    setView("preview");
    setNotice("Report finalised and ready to print.");
  };

  const refreshReportDocument = async (report) => {
    if (!report.backendId) return;
    const latest = await api.getReport(report.backendId);
    applySavedReport(report.id, latest);
  };

  const openReport = (report) => {
    setSelectedId(report.id);
    setView("preview");
  };

  const openInvoice = (report) => {
    const fee = Number(report.fee || 0);
    const discount = Number(report.discount || 0);
    const paid = Number(report.paid || 0);
    const due = Math.max(0, fee - discount - paid);
    if (due > 0) {
      setNotice(
        `Collect remaining balance of â‚¹${due.toFixed(
          2,
        )} before generating the invoice for ${report.number}.`,
      );
      return;
    }
    setInvoiceId(report.id);
    setView("invoice");
  };

  const reorderReportTests = async (reportId, orderedItemIds) => {
    try {
      const targetId = String(reportId);
      const res = await api.reorderReportItems(targetId, orderedItemIds);
      if (res) {
        setData((current) => {
          const next = { ...current };
          next.reports = (next.reports || []).map((r) => {
            if (
              String(r.id) === targetId ||
              String(r.backendId) === targetId ||
              String(r.number) === targetId
            ) {
              const updatedItems = res.items || [];
              const testMap = new Map();
              (r.tests || []).forEach((t) =>
                testMap.set(String(t.reportItemId || t.name), t),
              );

              const newTests = updatedItems.map((item) => {
                const existing =
                  testMap.get(String(item._id)) ||
                  testMap.get(item.testNameSnapshot);
                return {
                  ...(existing || {}),
                  name: item.testNameSnapshot,
                  formulaSnapshot: item.formulaSnapshot,
                  bookedServiceId: item.bookedServiceId,
                  parentPanelName: item.parentPanelName,
                  bookableTestId: item.bookableTestId,
                  parameterDefId: item.parameterDefId,
                  specimenContext: item.specimenContext,
                  calculationOverride: item.calculationOverride,
                  calculation: item.calculation,
                  optional: item.optional,
                  inputType: item.inputType,
                  resultConfig: item.resultConfig,
                  unit: item.unitSnapshot,
                  range: item.rangeSnapshot,
                  resultFlag:
                    item.referenceRangeReview != null
                      ? (item.resultFlag ?? "")
                      : undefined,
                  referenceBounds: item.referenceBounds,
                  referenceRangeReview: item.referenceRangeReview,
                  abnormalSettings: item.abnormalSettingsSnapshot,
                  value:
                    item.value !== undefined
                      ? item.value
                      : existing?.value || "",
                  remark:
                    item.remark !== undefined
                      ? item.remark
                      : existing?.remark || "",
                  rate: item.rateSnapshot,
                  alertable: item.alertableSnapshot,
                  reportItemId: item._id,
                  testId: item.testId,
                  category: item.categorySnapshot || existing?.category || "",
                  displayOrder: item.displayOrder,
                };
              });

              return {
                ...r,
                hasCustomItemOrder: true,
                tests: newTests,
              };
            }
            return r;
          });
          return next;
        });
        setNotice({
          message: "Investigation order saved successfully.",
          type: "success",
        });
        return res;
      }
    } catch (err) {
      console.warn("Backend reorderReportTests error:", err);
      throw err;
    }
  };

  const shareReportPdf = async () => {
    if (!selected) return;
    const outputMode = reportPrintOption;
    const fileName = `SD-Report-${selected.number}${
      outputMode === "without" ? "-without-letterhead" : ""
    }.pdf`;
    setReportPdfMode(outputMode);
    setIsGeneratingReportPdf(true);
    try {
      await new Promise((resolve) =>
        window.requestAnimationFrame(() =>
          window.requestAnimationFrame(resolve),
        ),
      );
      await awaitReportFonts();
      const reportElement = document.querySelector(".report-stack");
      if (!reportElement) throw new Error("Report preview is unavailable.");
      const { default: html2pdf } = await import("html2pdf.js");
      const pdf = await html2pdf()
        .set({
          margin: 0,
          filename: fileName,
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
          jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
          pagebreak: { mode: ["css", "legacy"] },
        })
        .from(reportElement)
        .outputPdf("blob");
      const file = new File([pdf], fileName, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        try {
          await navigator.share({
            files: [file],
            title: `Report ${selected.number}`,
          });
        } catch (error) {
          if (error?.name !== "AbortError") throw error;
        }
      } else {
        const downloadUrl = URL.createObjectURL(pdf);
        const link = document.createElement("a");
        link.href = downloadUrl;
        link.download = fileName;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
        setNotice("PDF generated and downloaded. It is ready to share.");
      }
    } catch {
      setNotice("Unable to generate the PDF. Please try again.");
    } finally {
      setReportPdfMode(null);
      setIsGeneratingReportPdf(false);
    }
  };

  const printCatalogue = () => {
    document.body.classList.add("print-catalogue");
    printDocument("SD-Test-Availability");
    window.setTimeout(
      () => document.body.classList.remove("print-catalogue"),
      1000,
    );
  };

  const createReport = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const patientId = form.get("patientId");
    const chosen = chosenInvestigations(form);
    if (!patientId || !chosen.tests.length) {
      setNotice({
        title: "Validation",
        message:
          "Choose a patient and at least one test group or individual investigation.",
        type: "warning",
      });
      return;
    }
    const patient = data.patients.find((item) => item.id === patientId);
    const formDoctorId = String(
      form.get("doctorId") || newReportDoctorId || "",
    ).trim();
    const doctorIdToUse = formDoctorId || patient?.doctorId || "";
    const referringDoctor = data.doctors.find(
      (doctor) =>
        doctor.id === doctorIdToUse || doctor.backendId === doctorIdToUse,
    );
    const inputFee = Number(form.get("fee") || 0);
    const calculatedFee = chosen.tests.reduce(
      (total, test) => total + Number(test.rate || 0),
      0,
    );
    const fee = inputFee > 0 ? inputFee : calculatedFee;
    const sampleType =
      String(form.get("sampleType") || patient?.sampleType || "Blood").trim() ||
      "Blood";
    const registeredOn =
      String(
        form.get("registeredOn") || patient?.registeredOn || date(),
      ).trim() || date();
    const collectedOn =
      String(form.get("collectedOn") || registeredOn).trim() || registeredOn;
    const reportedOn = String(form.get("reportedOn") || "").trim();
    const reportRows = makeResultRows(chosen.tests);

    let backendReport = null;
    let apiMsg = "";
    let apiErr = "";
    try {
      const patientIdentifier = patient?.backendId || patient?.id;
      const backendDoctorId =
        referringDoctor?.backendId ||
        (referringDoctor?.id?.length === 24 ? referringDoctor.id : undefined);
      try {
        backendReport = await api.createReport({
          patientId: patientIdentifier,
          doctorId: backendDoctorId,
          feeOverride: fee,
          sampleType,
          registeredOn,
          collectedOn,
          reportedOn,
          tests: chosen.tests.map((t) => t.name),
          bookableTestIds: chosen.tests.map((t) => t.id).filter(Boolean),
          testGroups: chosen.groups,
        });
      } catch (innerErr) {
        if (
          patient &&
          (innerErr.message?.toLowerCase().includes("not found") ||
            innerErr.status === 404)
        ) {
          const regResult = await api.createPatient({
            title: patient.title || "",
            name: patient.name,
            age: patient.age,
            ageUnit: patient.ageUnit || "Years",
            gender: patient.gender,
            mobile: patient.mobile || "",
            address: patient.address || "",
            sampleType,
            registeredOn,
            collectedOn,
            reportedOn,
            doctorId: backendDoctorId,
            tests: [],
          });
          if (regResult?.patient?._id) {
            patient.backendId = regResult.patient._id;
            backendReport = await api.createReport({
              patientId: regResult.patient._id,
              doctorId: backendDoctorId,
              feeOverride: fee,
              sampleType,
              registeredOn,
              collectedOn,
              reportedOn,
              tests: chosen.tests.map((t) => t.name),
              bookableTestIds: chosen.tests.map((t) => t.id).filter(Boolean),
              testGroups: chosen.groups,
            });
          }
        } else {
          throw innerErr;
        }
      }

      if (backendReport) {
        apiMsg =
          backendReport._apiMessage || "Draft report created successfully";
      }
    } catch (err) {
      if (stopRejectedWrite(err)) return;
      console.warn("Backend create report fallback:", err);
      apiErr = err.message || "Server connection error";
    }

    const report = backendReport
      ? {
          id: backendReport._id,
          backendId: backendReport._id,
          number: backendReport.reportNumber,
          patientId,
          sampleType,
          registeredOn: backendReport.registeredOn || registeredOn,
          collectedOn: backendReport.collectedOn || collectedOn,
          reportedOn: backendReport.reportedOn || reportedOn,
          status: backendReport.status || "Draft",
          reportDesignSnapshot: backendReport.reportDesignSnapshot,
          interpretation: backendReport.interpretation ?? "",
          ...(backendReport.interpretations !== undefined
            ? { interpretations: backendReport.interpretations }
            : {}),
          patientSnapshot: backendReport.patientSnapshot,
          doctorSnapshot: backendReport.doctorSnapshot,
          createdOn: registeredOn,
          fee: Number(backendReport.fee || fee || 0),
          paid: Number(backendReport.paid || 0),
          doctorId: referringDoctor?.id || backendReport.doctorId || "",
          doctorBackendId: referringDoctor?.backendId,
          doctorPercentage:
            referringDoctor?.referralPercentage ??
            backendReport.doctorSnapshot?.referralPercentage ??
            0,
          testGroups: chosen.groups,
          bookedServices: backendReport.bookedServices || [],
          finalResultIds: backendReport.finalResultIds,
          isPartial: backendReport.isPartial,
          invoice: backendReport.invoice || null,
          hasCustomItemOrder: Boolean(backendReport.hasCustomItemOrder),
          tests: (backendReport.items || []).map((i) => ({
            name: i.testNameSnapshot,
            formulaSnapshot: i.formulaSnapshot,
            bookedServiceId: i.bookedServiceId,
            parentPanelName: i.parentPanelName,
            bookableTestId: i.bookableTestId,
            parameterDefId: i.parameterDefId,
            specimenContext: i.specimenContext,
            calculationOverride: i.calculationOverride,
            calculation: i.calculation,
            optional: i.optional,
            inputType: i.inputType,
            resultConfig: i.resultConfig,
            unit: i.unitSnapshot,
            range: i.rangeSnapshot,
            resultFlag:
              i.referenceRangeReview != null ? (i.resultFlag ?? "") : undefined,
            referenceBounds: i.referenceBounds,
            referenceRangeReview: i.referenceRangeReview,
            abnormalSettings: i.abnormalSettingsSnapshot,
            value: i.value ?? "",
            remark: i.remark || "",
            rate: i.rateSnapshot,
            alertable: i.alertableSnapshot,
            reportItemId: i._id,
            testId: i.testId,
            category: i.categorySnapshot || "",
            displayOrder: i.displayOrder !== undefined ? i.displayOrder : 0,
          })),
        }
      : {
          id: crypto.randomUUID(),
          number: makeId("SD-R", data.reports.length),
          patientId,
          sampleType,
          registeredOn,
          collectedOn,
          reportedOn,
          status: "Draft",
          createdOn: registeredOn,
          fee,
          paid: 0,
          doctorId: referringDoctor?.id || "",
          doctorBackendId: referringDoctor?.backendId,
          doctorPercentage: referringDoctor?.referralPercentage || 0,
          doctorSnapshot: { name: referringDoctor?.name || "Self" },
          testGroups: chosen.groups,
          bookedServices: chosen.tests.map((t) => ({
            name: t.name,
            rateSnapshot: Number(
              t.rate || (t.name?.toLowerCase() === "hemoglobin" ? 500 : 0),
            ),
            testType: t.testType || "investigation",
          })),
          tests: reportRows,
        };

    save((current) => ({
      ...current,
      patients: current.patients.map((patient) =>
        patient.id === patientId && referringDoctor
          ? {
              ...patient,
              doctorId: referringDoctor.id,
              reference: referringDoctor.name,
            }
          : patient,
      ),
      reports: [report, ...current.reports],
    }));
    formElement?.reset?.();
    setNewReportPatientId("");
    setNewReportDoctorId("");
    setBookingFee(0);

    if (backendReport) {
      setNotice({
        message: apiMsg || "Draft report created successfully",
        type: "success",
      });
    } else if (apiErr) {
      setNotice({
        message: apiErr,
        type: "warning",
      });
    } else {
      setNotice({
        message: "Draft report created successfully",
        type: "success",
      });
    }

    setView("results");
  };

  const addTest = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const test = catalogueDetails({
      code: String(form.get("code") || "")
        .trim()
        .toUpperCase(),
      name: String(form.get("name") || "").trim(),
      category: String(form.get("category") || "").trim(),
      unit: String(form.get("unit") || "").trim(),
      range: String(form.get("range") || "").trim(),
      rate: form.get("rate"),
    });
    if (!test.name) return;
    if (
      catalogue.some(
        (item) => (item.name || "").toLowerCase() === test.name.toLowerCase(),
      )
    ) {
      setNotice("This investigation already exists.");
      return;
    }
    let backendTest = null;
    try {
      backendTest = await api.createTest({
        code: test.code,
        name: test.name,
        category: test.category || "Biochemistry",
        unit: test.unit || "",
        referenceRange: test.range,
        rate: Number(test.rate || 0),
      });
      setNotice(`âœ“ ${test.name} added to the test catalogue.`);
    } catch (err) {
      if (stopRejectedWrite(err)) return;
      console.warn("Backend add test fallback:", err);
      setNotice(`${test.name} added to the test catalogue.`);
    }
    const saved = {
      ...test,
      backendId: backendTest?._id,
      id: backendTest?._id || test.name,
    };
    save((current) => ({ ...current, tests: [...current.tests, saved] }));
    formElement?.reset?.();
  };

  const saveTest = async (originalName, draft) => {
    const updated = catalogueDetails({ ...draft, name: originalName });
    const existing = catalogue.find((t) => t.name === originalName);
    const targetId =
      existing?.backendId ||
      (existing?.id && String(existing.id).length === 24
        ? existing.id
        : null) ||
      originalName;
    let savedBackendId = existing?.backendId;
    try {
      const backendTest = await api.updateTest(targetId, {
        name: updated.name,
        category: updated.category,
        unit: updated.unit,
        referenceRange: updated.range,
        rate: Number(updated.rate || 0),
        alertable: updated.alertable !== false,
      });
      if (backendTest?._id) {
        savedBackendId = backendTest._id;
        updated.backendId = backendTest._id;
        updated.id = backendTest._id;
      }
      setNotice(`âœ“ ${updated.name} updated successfully.`);
    } catch (err) {
      if (stopRejectedWrite(err)) return;
      console.warn("Backend update test fallback:", err);
      setNotice(`${updated.name} updated.`);
    }
    save((current) => ({
      ...current,
      tests: current.tests.map((test) =>
        test.name === originalName
          ? {
              ...updated,
              backendId: savedBackendId,
              id: savedBackendId || test.id,
            }
          : test,
      ),
    }));
  };

  const removeTest = async (name) => {
    const existing = catalogue.find((t) => t.name === name);
    const targetId =
      existing?.backendId ||
      (existing?.id && String(existing.id).length === 24
        ? existing.id
        : null) ||
      name;
    try {
      await api.deleteTest(targetId);
      setNotice(`âœ“ ${name} removed from the catalogue.`);
    } catch (err) {
      if (stopRejectedWrite(err)) return;
      console.warn("Backend delete test fallback:", err);
      setNotice(`${name} removed from the catalogue.`);
    }
    save((current) => ({
      ...current,
      tests: current.tests.filter((test) => test.name !== name),
    }));
  };

  const addDoctor = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const raw = {
      name: String(form.get("name")).trim(),
      specialty: String(form.get("specialty")).trim(),
      mobile: String(form.get("mobile")).trim(),
      address: String(form.get("address")).trim(),
      referralPercentage: form.get("referralPercentage"),
    };
    if (!raw.name) return;
    let backendDoctor = null;
    try {
      backendDoctor = await api.createDoctor({
        name: raw.name,
        specialty: raw.specialty,
        mobile: raw.mobile,
        address: raw.address,
        referralPercentage: Number(raw.referralPercentage || 0),
      });
    } catch (err) {
      if (stopRejectedWrite(err)) return;
      console.warn("Backend add doctor fallback:", err);
    }
    const doctor = normaliseDoctor({
      id: backendDoctor?._id || crypto.randomUUID(),
      backendId: backendDoctor?._id,
      doctorCode:
        backendDoctor?.doctorCode || makeId("DR", data.doctors.length),
      name: raw.name,
      specialty: raw.specialty,
      mobile: raw.mobile,
      address: raw.address,
      referralPercentage: raw.referralPercentage,
    });
    save((current) => ({ ...current, doctors: [doctor, ...current.doctors] }));
    formElement?.reset?.();
    setNotice(`${doctor.name} saved to the referring doctor directory.`);
  };

  const updateDoctor = async (doctorId, draft) => {
    const updated = normaliseDoctor({ ...draft, id: doctorId });
    if (!updated.name) {
      setNotice("A doctor or organisation name is required.");
      return;
    }
    const existing = data.doctors.find((d) => d.id === doctorId);
    if (existing?.backendId || (doctorId && doctorId.length === 24)) {
      try {
        await api.updateDoctor(existing?.backendId || doctorId, {
          name: updated.name,
          specialty: updated.specialty,
          mobile: updated.mobile,
          address: updated.address,
          referralPercentage: Number(updated.referralPercentage || 0),
        });
      } catch (err) {
        if (stopRejectedWrite(err)) return;
        console.warn("Backend update doctor fallback:", err);
      }
    }
    save((current) => ({
      ...current,
      doctors: current.doctors.map((doctor) =>
        doctor.id === doctorId ? updated : doctor,
      ),
    }));
    setNotice(`${updated.name} updated.`);
  };

  const deleteDoctor = async (doctor) => {
    try {
      const backendId = doctor.backendId || (/^[a-f\d]{24}$/i.test(doctor.id) ? doctor.id : null);
      if (backendId) await api.updateDoctor(backendId, { isActive: false });
      save((current) => ({
        ...current,
        doctors: current.doctors.filter(({ id }) => id !== doctor.id),
      }));
      setNotice(`${doctor.name} removed from referring doctors.`);
    } catch (error) {
      if (stopRejectedWrite(error)) return;
      setNotice({ title: "Could not delete doctor", message: error.message, type: "error" });
    }
  };

  const collectPayment = async (report, paymentData) => {
    const isObject = typeof paymentData === "object" && paymentData !== null;
    const prevPaid = Number(report.paid || 0);
    const numTotal =
      isObject && paymentData.total !== undefined
        ? Number(paymentData.total)
        : Number(report.fee || 0);
    const numDiscount =
      isObject && paymentData.discount !== undefined
        ? Number(paymentData.discount)
        : Number(report.discount || 0);
    const paymentMethod =
      (isObject && (paymentData.paymentMode || paymentData.paymentMethod)) ||
      report.paymentMethod ||
      "Cash";

    let collectingNow = 0;
    if (isObject) {
      if (paymentData.collectingNow !== undefined) {
        collectingNow = Number(paymentData.collectingNow);
      } else if (paymentData.amount !== undefined) {
        collectingNow = Number(paymentData.amount);
      } else if (paymentData.received !== undefined) {
        const rVal = Number(paymentData.received);
        collectingNow = rVal >= prevPaid ? rVal - prevPaid : rVal;
      }
    } else {
      collectingNow = Number(paymentData || 0);
    }
    collectingNow = Math.max(0, collectingNow);

    const netPayable = Math.max(0, numTotal - numDiscount);
    const newTotalPaid = Math.min(netPayable, prevPaid + collectingNow);
    const newDue = Math.max(0, netPayable - newTotalPaid);

    if (report.backendId || (report.id && report.id.length === 24)) {
      try {
        const invoices = await api.getInvoices({
          reportId: report.backendId || report.id,
        });
        if (!invoices?.[0]?._id)
          throw new Error("No invoice found for this report.");
        await api.recordPayment(invoices[0]._id, {
          amount: collectingNow,
          method: paymentMethod,
          discount: numDiscount,
        });
      } catch (err) {
        if (stopRejectedWrite(err)) return;
        alert(err.message || "Payment could not be saved.");
        return;
      }
    } else {
      alert("Please sync this report before collecting payment.");
      return;
    }

    save((current) => ({
      ...current,
      reports: current.reports.map((item) =>
        item.id === report.id
          ? {
              ...item,
              fee: numTotal,
              discount: numDiscount,
              paid: newTotalPaid,
              paymentMethod: paymentMethod,
              paidOn: date(),
              isCollected: newDue === 0,
            }
          : item,
      ),
    }));

    const p = data.patients.find((item) => item.id === report.patientId);
    const pName = p ? patientName(p) : "Patient";
    if (newDue === 0) {
      setNotice({
        title: "Payment complete",
        message:
          prevPaid > 0
            ? `Due cleared: â‚¹${collectingNow.toFixed(
                2,
              )} collected for ${pName} (${
                report.number
              }). Full bill of â‚¹${numTotal.toFixed(
                2,
              )} is now Paid in Full. Tax Invoice is ready to print.`
            : `Full payment of â‚¹${collectingNow.toFixed(
                2,
              )} recorded for ${pName} (${
                report.number
              }). Tax Invoice is ready to print.`,
        type: "success",
      });
    } else {
      setNotice({
        title: "Partial payment recorded",
        message: `Partial payment of â‚¹${collectingNow.toFixed(
          2,
        )} recorded for ${pName} (${
          report.number
        }). Remaining due: â‚¹${newDue.toFixed(
          2,
        )}. Tax invoice will be generated upon full payment.`,
        type: "warning",
      });
    }
  };

  useEffect(() => {
    if (!reportPrintMode || !selected) return;
    let active = true;
    async function printReport() {
      await awaitReportFonts();
      if (!active) return;
      printDocument(
        "SD-Report-" +
          selected.number +
          (reportPrintMode === "without" ? "-without-letterhead" : ""),
      );
      setReportPrintMode(null);
    }
    printReport();
    return () => {
      active = false;
    };
  }, [reportPrintMode, selected]);

  const handleLogin = async (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const username = String(values.get("username") || "").trim();
    const password = String(values.get("password") || "");
    setLoginError("");

    if (!username || !password) {
      setLoginError("Please enter username/email and password.");
      return;
    }

    try {
      setAuthLoading(true);
      await api.login(username, password);
      setLoginError("");
      setNotice({
        type: "success",
        title: "Signed in",
        message: "New Sangam Diagnostic Centre",
      });
    } catch (err) {
      setLoginError(err.message || "Invalid username or password");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSendOtp = async (event) => {
    event.preventDefault();
    const identifier = forgotIdentifier.trim();
    if (!identifier) return;

    try {
      setAuthLoading(true);
      setAuthNotice("");
      const isEmail = identifier.includes("@");
      const payload = isEmail
        ? { email: identifier }
        : { username: identifier };
      const res = await api.forgetPassword(payload);

      const emailReturned = res?.email || identifier;
      setMaskedEmail(emailReturned);
      setAuthMode("reset");

      let msg = `OTP sent to ${emailReturned}. Valid for 10 minutes.`;
      if (res?.devOtp) {
        msg += ` [Dev OTP: ${res.devOtp}]`;
      }
      setAuthNotice(msg);
      setAuthNoticeType("success");
    } catch (err) {
      setAuthNotice(
        err.message ||
          "Failed to send OTP. Please check the email/username and try again.",
      );
      setAuthNoticeType("error");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendOtp = async () => {
    const identifier = forgotIdentifier.trim();
    if (!identifier) return;

    try {
      setAuthLoading(true);
      setAuthNotice("");
      const isEmail = identifier.includes("@");
      const payload = isEmail
        ? { email: identifier }
        : { username: identifier };
      const res = await api.forgetPassword(payload);

      let msg = `A new OTP has been sent to ${res?.email || identifier}.`;
      if (res?.devOtp) {
        msg += ` [Dev OTP: ${res.devOtp}]`;
      }
      setAuthNotice(msg);
      setAuthNoticeType("success");
    } catch (err) {
      setAuthNotice(err.message || "Failed to resend OTP.");
      setAuthNoticeType("error");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    if (newPassword.length < 6) {
      setAuthNotice("Password must be at least 6 characters long.");
      setAuthNoticeType("error");
      return;
    }
    if (newPassword !== confirmPassword) {
      setAuthNotice("Passwords do not match. Please re-enter.");
      setAuthNoticeType("error");
      return;
    }
    if (!resetOtp.trim()) {
      setAuthNotice("Please enter the 6-digit OTP code.");
      setAuthNoticeType("error");
      return;
    }

    try {
      setAuthLoading(true);
      setAuthNotice("");
      const identifier = forgotIdentifier.trim();
      const isEmail = identifier.includes("@");
      const payload = {
        ...(isEmail ? { email: identifier } : { username: identifier }),
        otp: resetOtp.trim(),
        newPassword,
      };

      await api.resetPassword(payload);

      setAuthMode("login");
      setResetOtp("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice({
        title: "Password reset successful",
        message:
          "Your password has been reset successfully! You can now log in with your new password.",
        type: "success",
      });
    } catch (err) {
      setAuthNotice(
        err.message || "Failed to reset password. Please verify the OTP.",
      );
      setAuthNoticeType("error");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      setLoginError(
        "Signed out on this device. Server logout will be retried when the connection returns.",
      );
    }
  };

  const value = {
    data,
    setData,
    view,
    setView,
    selectedId,
    setSelectedId,
    invoiceId,
    setInvoiceId,
    patientRecordId,
    setPatientRecordId,
    newReportPatientId,
    setNewReportPatientId,
    newReportDoctorId,
    setNewReportDoctorId,
    bookingFee,
    setBookingFee,
    bookingTests,
    viewDataError,
    viewDataLoading,
    loadViewData,
    invalidateBookingCatalogue: () => {
      resourceLoadedAt.current.delete("groups");
      resourceLoadedAt.current.delete("tests");
    },
    loadReports: () =>
      resourceStatus.reports !== "ready" && loadResource("reports"),
    bookingPickerKey,
    setBookingPickerKey,
    registrationGender,
    setRegistrationGender,
    reportPrintMode,
    setReportPrintMode,
    reportPrintOption,
    setReportPrintOption,
    reportPdfMode,
    setReportPdfMode,
    isGeneratingReportPdf,
    setIsGeneratingReportPdf,
    patientSearch,
    setPatientSearch,
    registrationRef,
    notice,
    setNotice,
    showPassword,
    setShowPassword,
    authMode,
    setAuthMode,
    forgotIdentifier,
    setForgotIdentifier,
    maskedEmail,
    setMaskedEmail,
    resetOtp,
    setResetOtp,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    showNewPassword,
    setShowNewPassword,
    authLoading,
    setAuthLoading,
    authNotice,
    setAuthNotice,
    authNoticeType,
    setAuthNoticeType,
    loginError,
    setLoginError,
    loggedIn,
    sessionState,
    workspaceKey,
    retrySession: () => restoreSession().catch(() => {}),
    setLoggedIn,
    currentUser,
    setCurrentUser,
    labProfile,
    setLabProfile,
    testGroups,
    setTestGroups,
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebar,

    // Computed
    selected,
    selectedPatient,
    invoiceReport,
    invoicePatient,
    recordPatient,
    finalReports,
    totalPatients,
    todayPatients,
    todayBookings,
    pendingReports,
    todayRevenue,
    todayRelease,
    latestReport,
    latestPatient,
    catalogue,

    // Methods
    save,
    chosenInvestigations,
    registerPatient,
    updatePatient,
    updateReport,
    applySavedReport,
    finalise,
    openReport,
    refreshReportDocument,
    openInvoice,
    shareReportPdf,
    printCatalogue,
    createReport,
    addTest,
    saveTest,
    removeTest,
    addDoctor,
    updateDoctor,
    deleteDoctor,
    collectPayment,
    handleLogin,
    handleLogout,
    handleSendOtp,
    handleResendOtp,
    handleResetPassword,
    reorderReportTests,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
}
