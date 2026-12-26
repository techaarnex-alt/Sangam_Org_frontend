import React, { lazy, Suspense } from "react";
import { Oval } from "react-loader-spinner";
import { useApp } from "./context/AppContext";
import Topbar from "./components/common/Topbar";
import Sidebar from "./components/common/Sidebar";
import Toast from "./components/common/Toast";
import Login from "./components/auth/Login";
import SessionDialog from "./components/auth/SessionDialog";
import Dashboard from "./components/dashboard/Dashboard";
const SystemSettings = lazy(
  () => import("./components/system_setting/SystemSettings"),
);
const Patients = lazy(() => import("./components/patients/Patients"));
const PatientRecord = lazy(() => import("./components/patients/PatientRecord"));
const TestBooking = lazy(() => import("./components/booking/TestBooking"));
const Billing = lazy(() => import("./components/billing/Billing"));
const ResultEntry = lazy(() => import("./components/results/ResultEntry"));
const Reports = lazy(() => import("./components/reports/Reports"));
const ReportPreview = lazy(() => import("./components/reports/ReportPreview"));
const InvoicePreview = lazy(
  () => import("./components/billing/InvoicePreview"),
);
const Doctors = lazy(() => import("./components/doctors/Doctors"));
const TestCatalogue = lazy(
  () => import("./components/catalogue/TestCatalogue"),
);
const BusinessReport = lazy(
  () => import("./components/business/BusinessReport"),
);
const Profile = lazy(() => import("./components/profile/Profile"));
const FormulaManagement = lazy(
  () => import("./components/formulas/FormulaManagement"),
);
const Settings = lazy(() => import("./components/settings/Settings"));

function WorkspaceLoading() {
  return (
    <div className="workspace-loading" role="status">
      <div aria-hidden="true">
        <Oval height={44} width={44} color="#d9002b" secondaryColor="#f5c4ce" />
      </div>
      <span>Loading workspace…</span>
    </div>
  );
}

export default function App() {
  const {
    loggedIn,
    view,
    sidebarCollapsed,
    viewDataError,
    viewDataLoading,
    loadViewData,
    sessionState,
    workspaceKey,
    retrySession,
  } = useApp();
  const locked = sessionState.status === "locked";

  if (sessionState.status === "restoring") return <WorkspaceLoading />;
  if (sessionState.status === "restore-failed") {
    return (
      <section className="panel" role="alert">
        <p>
          Could not restore your session. Check the connection and try again.
        </p>
        <button type="button" onClick={retrySession}>
          Retry connection
        </button>
      </section>
    );
  }

  if (!loggedIn) {
    return (
      <>
        <Toast />
        <Login />
      </>
    );
  }

  return (
    <>
      {!locked && <Toast />}
      <div
        key={workspaceKey}
        inert={locked}
        style={locked ? { visibility: "hidden" } : undefined}
        className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}
      >
        <Sidebar />
        <main className="workspace">
          <Topbar />
          <div className="workspace-content">
            {viewDataError ? (
              <section className="panel" role="alert">
                <p>Could not load this workspace.</p>
                <button type="button" onClick={loadViewData}>
                  Retry
                </button>
              </section>
            ) : viewDataLoading ? (
              <WorkspaceLoading />
            ) : (
              <Suspense fallback={<WorkspaceLoading />}>
                {view === "dashboard" && <Dashboard />}
                {view === "patients" && <Patients />}
                {view === "patientrecord" && <PatientRecord />}
                {view === "newreport" && <TestBooking />}
                {view === "billing" && <Billing />}
                {view === "results" && <ResultEntry />}
                {view === "reports" && <Reports />}
                {view === "preview" && <ReportPreview />}
                {view === "invoice" && <InvoicePreview />}
                {view === "doctors" && <Doctors />}
                {view === "tests" && <TestCatalogue />}
                {view === "business" && <BusinessReport loadingFallback={<WorkspaceLoading />} />}
                {view === "profile" && <Profile />}
                {view === "setting" && <Settings />}
                {view === "formulas" && <FormulaManagement />}
                {(view === "system-setting" || view === "system-setting/abnormal-results") && <SystemSettings section="abnormal" />}
                {view === "system-setting/printer" && <SystemSettings section="printer" />}
                {view === "system-setting/interpretations" && <SystemSettings section="interpretations" />}
              </Suspense>
            )}
          </div>
        </main>
      </div>
      {locked && <SessionDialog />}
    </>
  );
}
