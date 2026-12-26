import React, { useEffect, useState } from "react";
import { useApp } from "../../context/AppContext";
import { SangamMark, NavIcon } from "./Icons";
import HamburgerIcon from "./HamburgerIcon";
import {
  LuActivity,
  LuChevronDown,
  LuFileText,
  LuPlus,
  LuPrinter,
  LuUser,
} from "react-icons/lu";
import { RiFormula } from "react-icons/ri";
import "./Sidebar.css";

const baseSystemSettingsItems = [
  {
    key: "system-setting/abnormal-results",
    label: "Abnormal Result Settings",
    Icon: LuActivity,
  },
  {
    key: "system-setting/printer",
    label: "Customize Printer",
    Icon: LuPrinter,
  },
  {
    key: "system-setting/interpretations",
    label: "Interpretation Settings",
    Icon: LuFileText,
    roles: ["administrator", "pathologist"],
  },
];

export default function Sidebar() {
  const {
    view,
    setView,
    handleLogout,
    currentUser,
    sidebarCollapsed,
    toggleSidebar,
  } = useApp();

  const systemSettingsItems = baseSystemSettingsItems.filter(
    (item) => !item.roles || item.roles.includes(currentUser?.role),
  );
  const isExpanded = !sidebarCollapsed;
  const systemSettingsActive =
    view === "system-setting" ||
    systemSettingsItems.some((item) => item.key === view);
  const [systemSettingsOpen, setSystemSettingsOpen] =
    useState(systemSettingsActive);
  useEffect(() => {
    if (systemSettingsActive) setSystemSettingsOpen(true);
  }, [view, systemSettingsActive]);

  function toggleSystemSettings() {
    if (sidebarCollapsed) {
      toggleSidebar();
      setSystemSettingsOpen(true);
    } else {
      setSystemSettingsOpen((open) => !open);
    }
  }

  const handleToggle = (e) => {
    e.stopPropagation();
    toggleSidebar();
  };

  const navItems = [
    { key: "dashboard", label: "Dashboard" },
    { key: "patients", label: "Patients & Registration" },
    { key: "newreport", label: "Test Booking" },
    { key: "billing", label: "Billing & Invoicing" },
    { key: "results", label: "Result Entry" },
    { key: "reports", label: "Reports & Delivery" },
    { key: "doctors", label: "Referring Doctors" },
    { key: "tests", label: "Test Catalogue" },
    { key: "business", label: "Business Reports" },
    { key: "profile", label: "Laboratory Profile" },
    { key: "system-setting", label: "System Settings", iconName: "setting" },
    { key: "setting", label: "Account Settings" },
    ...(["administrator", "pathologist"].includes(currentUser?.role)
      ? [{ key: "formulas", label: "Formula Management" }]
      : []),
    // { key: 'logout', label: 'Log out' },
  ];

  const handleNavClick = (key) => {
    const path =
      key === "tests"
        ? "/test-catalogue"
        : key === "dashboard"
          ? "/"
          : `/${key}`;
    window.history.pushState({}, "", path);
    setView(key);
  };

  return (
    <div
      className={`sidebar-track ${sidebarCollapsed ? "is-collapsed" : "is-expanded"}`}
    >
      <aside
        className={`sidebar-aside ${sidebarCollapsed ? "is-collapsed" : "is-expanded"}`}
      >
        {/* Top Header with Hamburger Icon and Brand */}
        <div className="sidebar-header">
          {isExpanded ? (
            <div className="brand-expanded-area">
              <SangamMark compact />
              <button
                type="button"
                className="sidebar-toggle-btn"
                onClick={handleToggle}
                aria-label={
                  sidebarCollapsed
                    ? "Lock sidebar open"
                    : "Collapse to icon rail"
                }
                title={
                  sidebarCollapsed
                    ? "Lock sidebar open"
                    : "Collapse to icon rail"
                }
              >
                <HamburgerIcon size={20} />
              </button>
            </div>
          ) : (
            <div className="brand-collapsed-area">
              <button
                type="button"
                className="sidebar-toggle-btn-collapsed"
                onClick={handleToggle}
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <HamburgerIcon size={20} />
              </button>
            </div>
          )}
        </div>

        {/* Labsmart-style Blue Action Button (+) */}
        <div className="sidebar-quick-action">
          <button
            type="button"
            className="sidebar-action-btn"
            onClick={() => handleNavClick("patients")}
            title="New Test Booking / Patient Registration (+)"
          >
            <LuPlus className="action-plus-icon" />
            {isExpanded && <span className="action-btn-text">New Booking</span>}
          </button>
        </div>

        {/* Navigation List */}
        <nav className="sidebar-nav">
          {navItems.map(({ key, label, iconName = key }) => {
            if (key === "system-setting") {
              const showChildren = isExpanded && systemSettingsOpen;
              return (
                <div className="sidebar-settings-group" key={key}>
                  <button
                    type="button"
                    className={
                      "sidebar-nav-item sidebar-settings-parent" +
                      (systemSettingsActive || showChildren
                        ? " group-active"
                        : "")
                    }
                    onClick={toggleSystemSettings}
                    aria-expanded={showChildren}
                    aria-controls="sidebar-system-settings"
                    aria-label={label}
                    title={isExpanded ? undefined : label}
                  >
                    <span className="sidebar-icon-wrapper">
                      <NavIcon name={iconName} />
                    </span>
                    {isExpanded && (
                      <>
                        <span className="sidebar-nav-label">{label}</span>
                        <LuChevronDown
                          className="sidebar-settings-chevron"
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </button>
                  <div
                    id="sidebar-system-settings"
                    className="sidebar-settings-children"
                    hidden={!showChildren}
                  >
                    {systemSettingsItems.map(
                      ({ key: childKey, label: childLabel, Icon }, index) => {
                        const selected =
                          view === childKey || (index === 0 && view === key);
                        return (
                          <button
                            key={childKey}
                            className={
                              "sidebar-nav-item sidebar-settings-child" +
                              (selected ? " child-active" : "")
                            }
                            type="button"
                            aria-current={selected ? "page" : undefined}
                            onClick={() => handleNavClick(childKey)}
                          >
                            <span className="sidebar-icon-wrapper">
                              <Icon aria-hidden="true" />
                            </span>
                            <span className="sidebar-nav-label">
                              {childLabel}
                            </span>
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>
              );
            }
            const isActive = view === key;
            return (
              <button
                key={key}
                type="button"
                className={`sidebar-nav-item ${isActive ? "active" : ""}`}
                onClick={() => handleNavClick(key)}
                title={!isExpanded ? label : undefined}
              >
                <span className="sidebar-icon-wrapper">
                  {key === "formulas" ? (
                    <RiFormula aria-hidden="true" />
                  ) : key === "setting" ? (
                    <LuUser aria-hidden="true" />
                  ) : (
                    <NavIcon name={iconName} />
                  )}
                </span>
                {isExpanded && (
                  <span className="sidebar-nav-label">{label}</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Area with Logout and Credit */}
        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-nav-item logout"
            onClick={handleLogout}
            title="Log out"
          >
            <span className="sidebar-icon-wrapper">
              <NavIcon name="logout" />
            </span>
            {isExpanded && <span className="sidebar-nav-label">Log out</span>}
          </button>
          {isExpanded && (
            <p className="aarnex-credit">
              Created &amp; Designed by
              <img
                src="/Aarnex_Tech.jpeg"
                alt="Aarnex Tech"
                width="144"
                height="48"
              />
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
