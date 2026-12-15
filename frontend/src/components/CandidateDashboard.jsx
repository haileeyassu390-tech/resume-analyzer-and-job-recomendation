import React, { useEffect, useState } from "react";
import { getCandidateDashboard } from "../api";
import DashboardStatCard from "./dashboard/DashboardStatCard";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

const ACTIVITY_LABELS = {
  login: "Signed in",
  resume_analyzed: "Resume analyzed",
  recommendations_generated: "Job recommendations generated",
  job_view: "Viewed a job",
  job_saved: "Saved a job",
  job_unsaved: "Updated saved jobs",
  profile_updated: "Updated resume profile",
};

export default function CandidateDashboard({ user, onGoToAnalyzer, onGoToRecommendations, onGoToSaved, onGoToBuilder }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadDashboard() {
    setLoading(true);
    setError("");
    try {
      setData(await getCandidateDashboard());
    } catch (err) {
      setError(err.message || "Could not load your dashboard.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadDashboard(); }, []);

  if (loading && !data) return <section className="dashboard-page"><div className="dashboard-panel dashboard-loading">Loading your career dashboard…</div></section>;
  if (error && !data) return <section className="dashboard-page"><div className="dashboard-error" role="alert">{error}</div><button className="btn-secondary" onClick={loadDashboard}>Try again</button></section>;

  const resume = data?.latest_resume;
  const ranking = data?.ranking || {};
  const stats = [
    { label: "Profile completion", value: `${data?.profile_completion ?? 0}%`, hint: "Based on your profile details", icon: "candidate" },
    { label: "Resume analyses", value: data?.analysis_count ?? 0, hint: "Completed analyses", icon: "resume" },
    { label: "Skills identified", value: data?.identified_skills ?? 0, hint: "On your latest resume", icon: "skills" },
    { label: "Saved jobs", value: data?.saved_jobs_count ?? 0, hint: "In your personal list", icon: "saved" },
    { label: "Job matches", value: data?.matching_activity_count ?? 0, hint: "Generated for your resumes", icon: "match" },
  ];

  return (
    <section className="dashboard-page candidate-dashboard">
      <header className="dashboard-page-heading candidate-heading">
        <div><span className="dashboard-eyebrow">YOUR CAREER SPACE</span><h1>Welcome back, {user?.full_name?.split(" ")[0] || "there"}</h1><p>Your resume progress, job matches, and recent activity in one place.</p></div>
        <div className="candidate-heading-actions"><button type="button" className="btn-outline" onClick={onGoToBuilder}>AI Resume Builder <span aria-hidden="true">▤</span></button><button type="button" className="btn-primary" onClick={onGoToAnalyzer}>{resume ? "Analyze another resume" : "Upload your resume"} <span aria-hidden="true">→</span></button></div>
      </header>

      {error && <div className="dashboard-error" role="alert">{error}</div>}
      <div className="dashboard-stat-grid candidate-stat-grid">{stats.map((card) => <DashboardStatCard key={card.label} {...card} />)}</div>

      <div className="candidate-dashboard-grid">
        <section className="dashboard-panel candidate-resume-panel">
          <div className="dashboard-panel-heading"><div><h2>My Resume</h2><p>Your latest completed analysis</p></div><button type="button" className="btn-outline btn-compact" onClick={onGoToAnalyzer}>Open analyzer</button></div>
          {resume ? <>
            <div className="candidate-latest-resume">
              <span className="candidate-resume-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M14 3v5h5M9 13h6m-6 4h6"/></svg></span>
              <div><strong>{resume.filename}</strong><span>Analyzed {formatDate(resume.created_at)}</span></div>
              <div className="candidate-ats-score"><strong>{Math.round(resume.ats_score || 0)}</strong><span>ATS score</span></div>
            </div>
            <div className="candidate-skill-preview"><strong>Skills on your resume</strong><div className="dashboard-skill-list">{(resume.skills || []).slice(0, 8).map((skill) => <span key={skill} className="chip">{skill}</span>)}{!resume.skills?.length && <p>No skills have been identified yet.</p>}</div></div>
          </> : <div className="dashboard-empty candidate-empty"><p>You haven’t analyzed a resume yet. Upload one to see your ATS score, skills, and personalized job matches.</p><button type="button" className="btn-primary" onClick={onGoToAnalyzer}>Upload resume</button></div>}
          {data?.resume_history?.length > 0 && <div className="candidate-history"><strong>Resume history</strong>{data.resume_history.slice(0, 4).map((item) => <div key={item.id}><span>{item.filename}</span><small>{formatDate(item.created_at)} · {item.skills_count} skills · {Math.round(item.ats_score || 0)} score</small></div>)}</div>}
        </section>

        <section className="dashboard-panel candidate-ranking-panel">
          <div className="dashboard-panel-heading"><div><h2>My Ranking</h2><p>Platform profile readiness and engagement</p></div><span className="ranking-cup" aria-hidden="true">✦</span></div>
          {ranking.rank ? <>
            <div className="candidate-rank-display"><div className="candidate-rank-number">#{ranking.rank}</div><div><strong>of {ranking.total_candidates} candidates</strong><span>Performance score {ranking.performance_score}/100</span></div></div>
            <div className="dashboard-progress candidate-profile-progress"><i style={{ width: `${ranking.profile_completion}%` }} /></div>
            <div className="candidate-rank-note"><strong>How this is calculated</strong><p>{ranking.ranking_method}</p><small>This transparent platform score reflects profile readiness and analysis activity. It does not predict employability or determine job selection.</small></div>
          </> : <div className="dashboard-empty"><p>Your ranking will appear when your candidate profile is available.</p></div>}
        </section>
      </div>

      <div className="candidate-dashboard-grid candidate-activity-grid">
        <section className="dashboard-panel">
          <div className="dashboard-panel-heading"><div><h2>My Activity</h2><p>Your resume and job exploration timeline</p></div></div>
          <div className="candidate-timeline">{data?.recent_activity?.length ? data.recent_activity.map((activity) => (
            <div className="candidate-timeline-item" key={activity.id}><i /><div><strong>{ACTIVITY_LABELS[activity.type] || activity.type.replaceAll("_", " ")}</strong><span>{activity.summary}</span><small>{formatDate(activity.created_at)}</small></div></div>
          )) : <p className="dashboard-empty">Activity will appear here as you use the platform.</p>}</div>
        </section>

        <section className="dashboard-panel candidate-improvement-panel">
          <div className="dashboard-panel-heading"><div><h2>Profile Improvement</h2><p>Practical steps to strengthen your profile information</p></div></div>
          <div className="candidate-improvement-list">
            {(data?.profile_improvements || []).map((tip) => <div className="candidate-tip" key={tip}><span aria-hidden="true">!</span><p>{tip}</p></div>)}
            {(data?.resume_tips || []).map((tip, index) => <div className="candidate-tip" key={`resume-${index}`}><span aria-hidden="true">↗</span><p>{tip}</p></div>)}
            {!data?.profile_improvements?.length && !data?.resume_tips?.length && <div className="candidate-tip success"><span aria-hidden="true">✓</span><p>Your profile has the available core details. Keep your skills and resume current.</p></div>}
          </div>
          {data?.suggested_skills?.length > 0 && <div className="candidate-suggested-skills"><strong>Skills requested across current job listings</strong><p>Consider highlighting these if they match your experience:</p><div className="dashboard-skill-list">{data.suggested_skills.map((skill) => <span className="chip" key={skill}>{skill}</span>)}</div></div>}
        </section>
      </div>

      <div className="candidate-dashboard-grid candidate-activity-grid">
        <section className="dashboard-panel">
          <div className="dashboard-panel-heading"><div><h2>Recently Viewed Jobs</h2><p>Your latest job description views</p></div><button type="button" className="btn-outline btn-compact" onClick={onGoToRecommendations}>Recommendations</button></div>
          <JobRows rows={data?.recently_viewed_jobs || []} dateKey="viewed_at" empty="Open job descriptions to see them here." />
        </section>
        <section className="dashboard-panel">
          <div className="dashboard-panel-heading"><div><h2>Saved Jobs</h2><p>Positions you bookmarked</p></div><button type="button" className="btn-outline btn-compact" onClick={onGoToSaved}>View saved</button></div>
          <JobRows rows={data?.saved_jobs || []} dateKey="saved_at" empty="Save a job to keep it in your personal list." />
        </section>
      </div>

      <section className="dashboard-panel candidate-recommendations-panel">
        <div className="dashboard-panel-heading"><div><h2>Recent Recommendations</h2><p>Latest matches generated from your resume profiles</p></div><button type="button" className="btn-primary" disabled={!resume} onClick={onGoToRecommendations}>View recommendations</button></div>
        <JobRows rows={data?.recent_recommendations || []} score empty="Analyze a resume to get personalized job recommendations." />
      </section>
    </section>
  );
}

function JobRows({ rows = [], dateKey, score, empty }) {
  if (!rows.length) return <p className="dashboard-empty">{empty}</p>;
  return <div className="candidate-job-list">{rows.slice(0, 6).map((job, index) => <div className="candidate-job-row" key={`${job.id}-${index}`}><span className="candidate-job-mark" aria-hidden="true">{score ? "✦" : "↗"}</span><div><strong>{job.title}</strong><span>{job.company}</span></div>{score ? <strong className="candidate-match-score">{Math.round(job.score || 0)}%</strong> : <small>{formatDate(job[dateKey])}</small>}</div>)}</div>;
}
