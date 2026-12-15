import React from "react";

const ICONS = {
  users: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.5V20" /></>,
  active: <><path d="M12 3v3m0 12v3M3 12h3m12 0h3" /><circle cx="12" cy="12" r="6" /><path d="m9.5 12 1.7 1.7 3.4-3.8" /></>,
  resume: <><path d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M14 3v5h5M9 13h6m-6 4h6" /></>,
  match: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5M8 10.5h5m-2.5-2.5v5" /></>,
  candidate: <><circle cx="12" cy="8" r="3" /><path d="M5 21v-1a7 7 0 0 1 14 0v1m-7-4 2 2 4-5" /></>,
  new: <><path d="M12 20s-7-4.3-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.7-7 10-7 10Z" /><path d="M12 9v6m-3-3h6" /></>,
  saved: <><path d="M6 3h12v18l-6-4-6 4V3Z" /></>,
  skills: <><path d="m12 3 2.5 5.1 5.6.8-4 3.9.9 5.5-5-2.6-5 2.6.9-5.5-4-3.9 5.6-.8L12 3Z" /></>,
};

export default function DashboardStatCard({ label, value, hint, icon = "users", change }) {
  const trend = typeof change === "number";
  return (
    <article className="dashboard-stat-card">
      <span className={`dashboard-stat-icon icon-${icon}`} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          {ICONS[icon] || ICONS.users}
        </svg>
      </span>
      <div className="dashboard-stat-copy">
        <p>{label}</p>
        <strong>{value ?? "—"}</strong>
        <div className="dashboard-stat-foot">
          {hint && <span>{hint}</span>}
          {trend && <span className={`dashboard-change ${change >= 0 ? "positive" : "negative"}`}>{change > 0 ? "+" : ""}{change}%</span>}
        </div>
      </div>
    </article>
  );
}
