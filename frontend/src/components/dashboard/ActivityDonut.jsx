import React from "react";

export default function ActivityDonut({ active = 0, inactive = 0 }) {
  const total = active + inactive;
  const activePercent = total ? Math.round((active / total) * 100) : 0;
  return (
    <section className="dashboard-panel activity-donut-panel">
      <div className="dashboard-panel-heading">
        <div><h3>Active vs inactive</h3><p>Based on authenticated activity in the last 30 days</p></div>
      </div>
      <div className="dashboard-donut-layout">
        <div className="dashboard-donut" style={{ "--active-share": `${activePercent}%` }} role="img" aria-label={`${active} active and ${inactive} inactive users`}>
          <div><strong>{total ? `${activePercent}%` : "—"}</strong><span>active</span></div>
        </div>
        <div className="dashboard-donut-legend">
          <div><i className="active-dot" /><span>Active users</span><strong>{active}</strong></div>
          <div><i className="inactive-dot" /><span>Inactive users</span><strong>{inactive}</strong></div>
          <p>Accounts with no recorded sign-in or authenticated activity are not counted as active.</p>
        </div>
      </div>
    </section>
  );
}
