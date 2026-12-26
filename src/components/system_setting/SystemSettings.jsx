import React from "react";
import { useApp } from "../../context/AppContext";
import AbnormalResultSettings from "./AbnormalResultSettings";
import "../settings/Settings.css";
import ReportDesigner from "./ReportDesigner";
import InterpretationSettings from "./InterpretationSettings";

export default function SystemSettings({ section }) {
  const { currentUser } = useApp();

  if (!["administrator", "pathologist"].includes(currentUser?.role)) {
    return (
      <p className="page-container">
        You do not have access to System Settings.
      </p>
    );
  }

  return (
    <div className="settings-page-wrapper page-container">
      {section === "printer" ? (
        <ReportDesigner standalone />
      ) : section === "interpretations" ? (
        <InterpretationSettings />
      ) : (
        <AbnormalResultSettings canApprove />
      )}
    </div>
  );
}
