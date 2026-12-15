import React, { useEffect, useState } from "react";
import {
  getAdminAnalytics,
  getAdminCandidate,
  getAdminOverview,
  listAdminActiveUsers,
  listAdminNewUsers,
  listAdminTopPerformers,
} from "../api";
import DashboardStatCard from "./dashboard/DashboardStatCard";
import TrendChart from "./dashboard/TrendChart";
import ActivityDonut from "./dashboard/ActivityDonut";

const PAGE_SIZE = 10;
const NAV_ITEMS = [
  ["overview", "Customer Overview"],
  ["performers", "Top Performers"],
  ["new", "New Users"],
  ["active", "Active Users"],
];

function formatDate(value) {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function Pager({ skip, total, onChange }) {
  const page = Math.floor(skip / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="dashboard-pager">
      <span>Page {page} of {pages} · {total} users</span>
      <div>
        <button type="button" className="btn-secondary" disabled={skip === 0} onClick={() => onChange(Math.max(skip - PAGE_SIZE, 0))}>Previous</button>
        <button type="button" className="btn-secondary" disabled={skip + PAGE_SIZE >= total} onClick={() => onChange(skip + PAGE_SIZE)}>Next</button>
      </div>
    </div>
  );
}

function EmptyTable({ children }) {
  return <div className="dashboard-empty">{children}</div>;
}

export default function AdminDashboard({ onOpenJobs, onOpenResumeBuilder }) {
  const [view, setView] = useState("overview");
  const [overview, setOverview] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [period, setPeriod] = useState("weekly");
  const [performers, setPerformers] = useState([]);
  const [performerMethod, setPerformerMethod] = useState("");
  const [performerQuery, setPerformerQuery] = useState("");
  const [performerSkill, setPerformerSkill] = useState("");
  const [performerStatus, setPerformerStatus] = useState("");
  const [newUsers, setNewUsers] = useState({ items: [], total: 0 });
  const [activeUsers, setActiveUsers] = useState({ items: [], total: 0 });
  const [newFilters, setNewFilters] = useState({ query: "", dateFrom: "", dateTo: "" });
  const [activeFilters, setActiveFilters] = useState({ query: "", activeDays: 30 });
  const [newSkip, setNewSkip] = useState(0);
  const [activeSkip, setActiveSkip] = useState(0);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadOverview() {
    setLoading(true);
    setError("");
    try {
      const [summary, chartData] = await Promise.all([getAdminOverview(), getAdminAnalytics(period)]);
      setOverview(summary);
      setAnalytics(chartData);
    } catch (err) {
      setError(err.message || "Could not load dashboard analytics.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadOverview(); }, [period]);

  async function loadPerformers() {
    try {
      const response = await listAdminTopPerformers({ query: performerQuery, skill: performerSkill, profileStatus: performerStatus, limit: 10 });
      setPerformers(response.items || []);
      setPerformerMethod(response.ranking_method || "");
    } catch (err) {
      setError(err.message || "Could not load candidate rankings.");
    }
  }

  async function loadNewUsers(skip = newSkip) {
    try {
      setNewUsers(await listAdminNewUsers({ ...newFilters, skip, limit: PAGE_SIZE }));
      setNewSkip(skip);
    } catch (err) {
      setError(err.message || "Could not load new users.");
    }
  }

  async function loadActiveUsers(skip = activeSkip) {
    try {
      setActiveUsers(await listAdminActiveUsers({ ...activeFilters, skip, limit: PAGE_SIZE }));
      setActiveSkip(skip);
    } catch (err) {
      setError(err.message || "Could not load active users.");
    }
  }

  useEffect(() => {
    if (view === "performers") loadPerformers();
    if (view === "new") loadNewUsers(0);
    if (view === "active") loadActiveUsers(0);
  }, [view]);

  async function openCandidate(candidateId) {
    setSelectedCandidate({ loading: true });
    try {
      setSelectedCandidate(await getAdminCandidate(candidateId));
    } catch (err) {
      setSelectedCandidate({ error: err.message || "Could not load candidate profile." });
    }
  }

  const performanceSeries = (analytics?.candidate_performance || []).map((candidate) => candidate.score);
  const overviewCards = overview ? [
    { label: "Registered users", value: overview.total_users, hint: `${overview.total_administrators} administrators`, icon: "users" },
    { label: "Candidates", value: overview.total_candidates, hint: `${overview.new_users} new this week`, icon: "candidate", change: overview.changes_30d.registrations },
    { label: "Active users", value: overview.active_users, hint: `Last ${overview.active_period_days} days`, icon: "active" },
    { label: "Resume analyses", value: overview.total_resume_analyses, hint: "Completed submissions", icon: "resume", change: overview.changes_30d.resume_analyses },
    { label: "Job matches", value: overview.total_job_recommendations, hint: "Persisted recommendations", icon: "match", change: overview.changes_30d.job_recommendations },
  ] : [];

  return (
    <section className="dashboard-page admin-dashboard">
      <header className="dashboard-page-heading">
        <div>
          <span className="dashboard-eyebrow">PLATFORM MANAGEMENT</span>
          <h1>Admin Dashboard</h1>
          <p>Monitor account growth, candidate activity, and platform engagement.</p>
        </div>
        <div className="admin-heading-actions"><button className="btn-outline" type="button" onClick={onOpenResumeBuilder}>Resume Builder <span aria-hidden="true">▤</span></button><button className="btn-outline" type="button" onClick={onOpenJobs}>Manage job listings <span aria-hidden="true">→</span></button></div>
      </header>

      <nav className="dashboard-subnav" aria-label="Admin dashboard sections">
        {NAV_ITEMS.map(([id, label]) => (
          <button key={id} type="button" className={view === id ? "selected" : ""} onClick={() => { setError(""); setView(id); }}>{label}</button>
        ))}
      </nav>

      {overviewCards.length > 0 && (
        <div className="dashboard-stat-grid admin-stat-grid">
          {overviewCards.map((card) => <DashboardStatCard key={card.label} {...card} />)}
        </div>
      )}
      {error && <div className="dashboard-error" role="alert">{error}</div>}

      {view === "overview" && (
        <>
          <div className="dashboard-section-heading">
            <div><h2>Customer Overview</h2><p>Real account and platform records from the database.</p></div>
            <div className="dashboard-period-toggle" aria-label="Analytics period">
              <button type="button" className={period === "weekly" ? "selected" : ""} onClick={() => setPeriod("weekly")}>Weekly</button>
              <button type="button" className={period === "monthly" ? "selected" : ""} onClick={() => setPeriod("monthly")}>Monthly</button>
            </div>
          </div>
          {loading && !overview ? <div className="dashboard-panel dashboard-loading">Loading account statistics…</div> : overview && (
            <>
              <div className="dashboard-stat-grid dashboard-stat-grid-secondary">
                <DashboardStatCard label="New users" value={overview.new_users} hint="Registered in the last 7 days" icon="new" />
                <DashboardStatCard label="Inactive users" value={overview.inactive_users} hint="No activity in selected window" icon="users" />
                <DashboardStatCard label="Resume uploads" value={overview.uploaded_resumes} hint="Stored resume analyses" icon="resume" />
              </div>
              <div className="dashboard-chart-grid">
                <TrendChart title="Candidate registrations" subtitle="New accounts over time" labels={analytics?.labels} series={[{ name: "Registrations", values: analytics?.registrations || [], color: "var(--chart-blue)" }]} />
                <ActivityDonut active={overview.active_users} inactive={overview.inactive_users} />
                <TrendChart title="Platform activity" subtitle="Unique users with authenticated activity" labels={analytics?.labels} series={[{ name: "Active users", values: analytics?.active_users || [], color: "var(--chart-teal)" }]} />
                <TrendChart title="Resume analyses and job matches" subtitle="Persisted records by period" labels={analytics?.labels} series={[
                  { name: "Resume analyses", values: analytics?.resume_analyses || [], color: "var(--chart-purple)" },
                  { name: "Job matches", values: analytics?.job_recommendations || [], color: "var(--chart-orange)" },
                ]} />
              </div>
            </>
          )}
        </>
      )}

      {view === "performers" && (
        <section className="dashboard-panel dashboard-table-panel">
          <div className="dashboard-panel-heading">
            <div><h2>Top Performers</h2><p>Platform engagement and profile readiness, not employment suitability.</p></div>
          </div>
          <form className="dashboard-filter-form" onSubmit={(event) => { event.preventDefault(); loadPerformers(); }}>
            <input className="form-input" placeholder="Search name or candidate ID" value={performerQuery} onChange={(event) => setPerformerQuery(event.target.value)} />
            <input className="form-input" placeholder="Filter by skill" value={performerSkill} onChange={(event) => setPerformerSkill(event.target.value)} />
            <select className="form-select" value={performerStatus} onChange={(event) => setPerformerStatus(event.target.value)}>
              <option value="">All profile statuses</option><option value="complete">Complete (80%+)</option><option value="incomplete">Incomplete</option>
            </select>
            <button className="btn-primary" type="submit">Apply filters</button>
          </form>
          <div className="dashboard-table-scroll">
            <table className="dashboard-table">
              <thead><tr><th>Rank</th><th>Candidate</th><th>Skills</th><th>Profile</th><th>Analyses</th><th>Score</th><th>Profile</th></tr></thead>
              <tbody>{performers.map((candidate) => (
                <tr key={candidate.candidate_id}>
                  <td><span className={`rank-medal rank-${candidate.rank}`}>{candidate.rank <= 3 ? ["🥇", "🥈", "🥉"][candidate.rank - 1] : `#${candidate.rank}`}</span></td>
                  <td><button className="dashboard-user-link" type="button" onClick={() => openCandidate(candidate.candidate_id)}><span className="dashboard-avatar">{candidate.full_name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><span><strong>{candidate.full_name}</strong><small>ID {candidate.candidate_id}</small></span></button></td>
                  <td><div className="dashboard-skill-list dashboard-table-skills">{candidate.skills.slice(0, 3).map((skill) => <span className="chip" key={skill}>{skill}</span>)}{candidate.skills.length > 3 && <span className="dashboard-more-skills">+{candidate.skills.length - 3}</span>}{!candidate.skills.length && <small>No skills yet</small>}</div><small>{candidate.skills_count} identified</small></td>
                  <td><div className="dashboard-progress"><i style={{ width: `${candidate.profile_completion}%` }} /></div><small>{candidate.profile_completion}% · {candidate.profile_status}</small></td>
                  <td>{candidate.completed_analyses}</td>
                  <td><strong className="performance-score">{candidate.performance_score}</strong></td>
                  <td><button className="btn-outline btn-compact" type="button" onClick={() => openCandidate(candidate.candidate_id)}>Open</button></td>
                </tr>
              ))}</tbody>
            </table>
            {performers.length === 0 && <EmptyTable>No candidates match these filters.</EmptyTable>}
          </div>
          <div className="dashboard-ranking-method"><strong>How the score works</strong><p>{performerMethod}</p><small>Protected characteristics are not used. Rankings do not select or reject applicants.</small></div>
          <div className="dashboard-chart-grid dashboard-performance-chart">
            <TrendChart title="Candidate performance" subtitle="Top five platform engagement and profile scores" labels={(analytics?.candidate_performance || []).map((candidate) => candidate.name.split(" ")[0])} series={[{ name: "Performance score", values: performanceSeries, color: "var(--chart-purple)" }]} />
          </div>
        </section>
      )}

      {view === "new" && (
        <section className="dashboard-panel dashboard-table-panel">
          <div className="dashboard-panel-heading"><div><h2>New Users</h2><p>Recently registered accounts and their profile readiness.</p></div></div>
          <form className="dashboard-filter-form" onSubmit={(event) => { event.preventDefault(); loadNewUsers(0); }}>
            <input className="form-input" placeholder="Search name or email" value={newFilters.query} onChange={(event) => setNewFilters((old) => ({ ...old, query: event.target.value }))} />
            <label>From <input className="form-input" type="date" value={newFilters.dateFrom} onChange={(event) => setNewFilters((old) => ({ ...old, dateFrom: event.target.value }))} /></label>
            <label>To <input className="form-input" type="date" value={newFilters.dateTo} onChange={(event) => setNewFilters((old) => ({ ...old, dateTo: event.target.value }))} /></label>
            <button className="btn-primary" type="submit">Apply filters</button>
          </form>
          <UserTable users={newUsers.items} onOpen={openCandidate} showCreated />
          <Pager skip={newSkip} total={newUsers.total} onChange={loadNewUsers} />
        </section>
      )}

      {view === "active" && (
        <section className="dashboard-panel dashboard-table-panel">
          <div className="dashboard-panel-heading"><div><h2>Active Candidates</h2><p>Activity is based on real sign-in or authenticated platform requests.</p></div></div>
          <form className="dashboard-filter-form" onSubmit={(event) => { event.preventDefault(); loadActiveUsers(0); }}>
            <input className="form-input" placeholder="Search name or email" value={activeFilters.query} onChange={(event) => setActiveFilters((old) => ({ ...old, query: event.target.value }))} />
            <label>Active within <select className="form-select" value={activeFilters.activeDays} onChange={(event) => setActiveFilters((old) => ({ ...old, activeDays: Number(event.target.value) }))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select></label>
            <button className="btn-primary" type="submit">Apply filters</button>
          </form>
          <UserTable users={activeUsers.items} onOpen={openCandidate} showActivity />
          <Pager skip={activeSkip} total={activeUsers.total} onChange={loadActiveUsers} />
        </section>
      )}

      {selectedCandidate && <div className="modal-backdrop" role="presentation" onClick={() => setSelectedCandidate(null)}>
        <section className="modal-content dashboard-profile-modal" role="dialog" aria-modal="true" aria-labelledby="candidate-profile-title" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header"><div><h2 id="candidate-profile-title">Candidate profile</h2><p>Platform profile and readiness details</p></div><button type="button" className="close-btn" aria-label="Close candidate profile" onClick={() => setSelectedCandidate(null)}>×</button></div>
          {selectedCandidate.loading ? <p>Loading profile…</p> : selectedCandidate.error ? <div className="dashboard-error">{selectedCandidate.error}</div> : <>
            <div className="dashboard-profile-identity"><span className="dashboard-avatar large">{selectedCandidate.full_name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><div><h3>{selectedCandidate.full_name}</h3><p>{selectedCandidate.email}</p><small>Candidate ID {selectedCandidate.candidate_id} · joined {formatDate(selectedCandidate.created_at)}</small></div></div>
            <div className="dashboard-profile-grid"><div><span>Performance score</span><strong>{selectedCandidate.performance_score}</strong></div><div><span>Profile completion</span><strong>{selectedCandidate.profile_completion}%</strong></div><div><span>Resume analyses</span><strong>{selectedCandidate.analysis_count}</strong></div><div><span>Identified skills</span><strong>{selectedCandidate.skills.length}</strong></div></div>
            <h3>Skills</h3><div className="dashboard-skill-list">{selectedCandidate.skills.length ? selectedCandidate.skills.map((skill) => <span className="chip" key={skill}>{skill}</span>) : <p>No skills recorded yet.</p>}</div>
            <h3>Education</h3><div className="dashboard-skill-list">{selectedCandidate.education.length ? selectedCandidate.education.map((item, index) => <span className="chip" key={`${item}-${index}`}>{item}</span>) : <p>No education details recorded.</p>}</div>
            {selectedCandidate.latest_resume && <p className="dashboard-profile-resume">Latest resume: {selectedCandidate.latest_resume.filename} · ATS score {Math.round(selectedCandidate.latest_resume.ats_score || 0)}</p>}
          </>}
        </section>
      </div>}
    </section>
  );
}

function UserTable({ users = [], onOpen, showCreated = false, showActivity = false }) {
  return (
    <div className="dashboard-table-scroll">
      <table className="dashboard-table">
        <thead><tr><th>User</th><th>Role</th>{showCreated && <th>Registered</th>}<th>Status</th><th>Profile</th>{showActivity && <th>Recent activity</th>}<th>Resume analyses</th><th></th></tr></thead>
        <tbody>{users.map((user) => (
          <tr key={user.id}>
            <td><span className="dashboard-user-inline"><span className="dashboard-avatar">{user.full_name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><span><strong>{user.full_name}</strong><small>{user.email}</small></span></span></td>
            <td><span className="dashboard-role">{user.role}</span></td>
            {showCreated && <td>{formatDate(user.created_at)}</td>}
            <td><span className={`dashboard-status status-${user.account_status}`}>{user.account_status}</span></td>
            <td>{user.profile_completion}%</td>
            {showActivity && <td>{user.recent_activity_count} events · {formatDate(user.last_activity_at)}</td>}
            <td>{user.analysis_count}</td>
            <td>{user.role === "candidate" && <button className="btn-outline btn-compact" type="button" onClick={() => onOpen(user.id)}>Open</button>}</td>
          </tr>
        ))}</tbody>
      </table>
      {users.length === 0 && <EmptyTable>No users found for this filter.</EmptyTable>}
    </div>
  );
}
