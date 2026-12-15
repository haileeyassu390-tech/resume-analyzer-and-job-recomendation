import React from "react";
import { useLanguage } from "../LanguageContext";
import ThemeControl from "./ThemeControl";

export default function Navbar({ user, activeTab, setActiveTab, onOpenAuth, onLogout, savedCount = 0, hasResume = false, language, onToggleLanguage }) {
  const { t } = useLanguage();
  return (
    <header className="navbar">
      <div className="brand" onClick={() => setActiveTab("analyzer")}>
        <div className="brand-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
            <polyline points="14 2 14 8 20 8"></polyline>
            <line x1="16" y1="13" x2="8" y2="13"></line>
            <line x1="16" y1="17" x2="8" y2="17"></line>
            <polyline points="10 9 9 9 8 9"></polyline>
          </svg>
        </div>
        <div>
          <span className="brand-text">HAJOBEMA</span>
        </div>
      </div>

      <nav className="nav-links">
        {user?.role === "candidate" && (
          <button className={`nav-tab ${activeTab === "builder" ? "active" : ""}`} onClick={() => setActiveTab("builder")}>
            <span aria-hidden="true">▤ </span>AI Resume Builder
          </button>
        )}
        {user?.role === "admin" && (
          <button className={`nav-tab ${activeTab === "builder-admin" ? "active" : ""}`} onClick={() => setActiveTab("builder-admin")}>
            <span aria-hidden="true">▤ </span>Builder Management
          </button>
        )}
        {user && (
          <button
            className={`nav-tab ${activeTab === "dashboard" ? "active" : ""}`}
            onClick={() => setActiveTab("dashboard")}
          >
            {t("Dashboard")}
          </button>
        )}
        <button
          className={`nav-tab ${activeTab === "analyzer" ? "active" : ""}`}
          onClick={() => setActiveTab("analyzer")}
        >
          {t("Resume Analyzer")}
        </button>
        <button
          className={`nav-tab ${activeTab === "jobs" ? "active" : ""}`}
          onClick={() => setActiveTab("jobs")}
        >
          {t("Job Explorer")}
        </button>
        {user && (
          <button
            className={`nav-tab ${activeTab === "recommendations" ? "active" : ""}`}
            onClick={() => setActiveTab("recommendations")}
            disabled={!hasResume}
          >
            {t("Recommendations")}
          </button>
        )}
        {user && (
          <button
            className={`nav-tab ${activeTab === "saved" ? "active" : ""}`}
            onClick={() => setActiveTab("saved")}
          >
            {t("Saved Jobs")} {savedCount > 0 && `(${savedCount})`}
          </button>
        )}
        {user && user.role === "admin" && (
          <button
            className={`nav-tab ${activeTab === "admin" ? "active" : ""}`}
            onClick={() => setActiveTab("admin")}
          >
            {t("Admin Portal")}
          </button>
        )}
      </nav>

      <div className="nav-user">
        <ThemeControl />
        <button className="language-toggle" type="button" onClick={onToggleLanguage} aria-label={language === "en" ? "Switch language to Amharic" : "ቋንቋውን ወደ እንግሊዝኛ ቀይር"}>
          {language === "en" ? "አማርኛ" : "English"}
        </button>
        {user ? (
          <>
            <div className="user-badge">
              <span className="user-name">{user.full_name}</span>
              <span className={`user-role role-${user.role}`}>{t(user.role)}</span>
            </div>
            <button className="btn-secondary" onClick={onLogout}>
              {t("Sign Out")}
            </button>
          </>
        ) : (
          <button className="btn-primary" onClick={onOpenAuth}>
            {t("Sign In / Register")}
          </button>
        )}
      </div>
    </header>
  );
}
