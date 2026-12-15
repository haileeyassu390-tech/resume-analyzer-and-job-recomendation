import React, { useEffect, useState } from "react";
import { listJobs, saveJob, unsaveJob, listSavedJobs, getSkillTrends, trackJobView } from "../api";
import ApplyButton from "./ApplyButton";
import CompanyEmail from "./CompanyEmail";
import SalaryRange from "./SalaryRange";
import JobDates from "./JobDates";
import { useLanguage } from "../LanguageContext";

export default function JobSearch({ authed, canApply = true, onPromptLogin, onSavedChange }) {
  const { t } = useLanguage();
  const [jobs, setJobs] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [savedJobIds, setSavedJobIds] = useState(new Set());
  const [selectedJob, setSelectedJob] = useState(null);
  const [skillTrends, setSkillTrends] = useState([]);

  useEffect(() => {
    fetchJobs(query);
    getSkillTrends().then(setSkillTrends).catch(() => setSkillTrends([]));
    if (authed) {
      loadSaved();
    }
  }, [authed]);

  async function fetchJobs(q) {
    setLoading(true);
    try {
      const data = await listJobs(q);
      setJobs(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  async function loadSaved() {
    try {
      const data = await listSavedJobs();
      setSavedJobIds(new Set(data.map((j) => j.id)));
    } catch {
      // ignore
    }
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    fetchJobs(query);
  }

  function openJob(job) {
    if (authed) trackJobView(job.id).catch(() => {});
    setSelectedJob(job);
  }

  async function handleToggleSave(jobId) {
    if (!authed) {
      onPromptLogin();
      return;
    }
    try {
      if (savedJobIds.has(jobId)) {
        await unsaveJob(jobId);
        setSavedJobIds((prev) => {
          const next = new Set(prev);
          next.delete(jobId);
          return next;
        });
      } else {
        await saveJob(jobId);
        setSavedJobIds((prev) => new Set(prev).add(jobId));
      }
      if (onSavedChange) onSavedChange();
    } catch (err) {
      alert(err.message || "Could not save job.");
    }
  }

  return (
    <section>
      <div className="card" style={{ marginBottom: "2rem" }}>
        <h2>{t("Explore Open Tech Positions")}</h2>
        <p style={{ marginBottom: "1.25rem" }}>
          {t("Browse all advertised jobs or search by position title, company name, or location.")}
        </p>

        <form onSubmit={handleSearchSubmit} style={{ display: "flex", gap: "0.75rem" }}>
          <input
            type="text"
            className="form-input"
            placeholder={t("Search by title (e.g., Python, React, DevOps) or company...")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (e.target.value === "") fetchJobs("");
            }}
          />
          <button type="submit" className="btn-primary" style={{ flexShrink: 0 }}>
            {t("Search Jobs")}
          </button>
        </form>
      </div>

      {skillTrends.length > 0 && <div className="card skill-trends-card">
        <h3>{t("Skills appearing in job postings")}</h3>
        <p>{t("Frequency across the current job catalog; this is a snapshot, not a forecast.")}</p>
        <div className="skill-trends-list">
          {skillTrends.map(({ skill, job_count, share_percent }) => (
            <div className="skill-trend-row" key={skill}>
              <span>{skill}</span>
              <div className="progress-bar-bg"><div className="progress-bar-fill" style={{ width: `${share_percent}%` }} /></div>
              <strong>{job_count} jobs</strong>
            </div>
          ))}
        </div>
      </div>}

      {loading ? (
        <div className="card" style={{ textAlign: "center", padding: "3rem" }}>
          <span className="spinner" style={{ width: 32, height: 32, marginBottom: "1rem" }}></span>
          <p>Loading jobs...</p>
        </div>
      ) : jobs.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">🔍</div>
          <h3>{t("No positions matching")} "{query}"</h3>
          <p>{t("Try searching for different keywords or clear the filter.")}</p>
          <button className="btn-secondary" style={{ marginTop: "1rem" }} onClick={() => { setQuery(""); fetchJobs(""); }}>
            {t("Reset Search")}
          </button>
        </div>
      ) : (
        <div className="jobs-grid">
          {jobs.map((job) => {
            const isSaved = savedJobIds.has(job.id);
            return (
              <article className="card job-card" key={job.id}>
                <div>
                  <div className="job-header">
                    <div>
                      <h3 style={{ fontSize: "1.15rem", marginBottom: "0.25rem" }}>{job.title}</h3>
                      <div style={{ color: "var(--primary-light)", fontWeight: 600 }}>{job.company}</div>
                    </div>
                  </div>

                  <div className="job-company-row">
                    <JobDates job={job} />
                    <SalaryRange job={job} />
                    <span className="job-pill">📍 {job.location}</span>
                    <span className="job-pill">⏱ {job.job_type}</span>
                    <span className="job-pill">🎓 {job.min_experience} yrs min</span>
                  </div>

                  <p style={{ fontSize: "0.9rem", color: "var(--text-muted)", marginBottom: "1rem", lineHeight: 1.4 }}>
                    {job.description.length > 140 ? `${job.description.substring(0, 140)}...` : job.description}
                  </p>

                  <div className="job-skills-section">
                    <div style={{ fontSize: "0.8rem", color: "var(--text-subtle)", fontWeight: 600, marginBottom: "0.3rem" }}>
                      {t("Required Technologies:")}
                    </div>
                    <div className="chip-container">
                      {job.required_skills && job.required_skills.map((s) => (
                        <span className="chip" key={s}>
                          {s}
                        </span>
                      ))}
                    </div>
                    <CompanyEmail job={job} />
                  </div>
                </div>

                <div className="job-footer">
                  {canApply && <ApplyButton job={job} />}
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: "0.85rem", padding: "0.45rem 0.85rem" }}
                    onClick={() => openJob(job)}
                  >
                    {t("View Description")}
                  </button>
                  <button
                    type="button"
                    className={isSaved ? "btn-secondary" : "btn-primary"}
                    style={{ fontSize: "0.85rem", padding: "0.45rem 0.85rem" }}
                    onClick={() => handleToggleSave(job.id)}
                  >
                    {isSaved ? "★ Saved" : "☆ Save"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {selectedJob && (
        <div className="modal-backdrop" onClick={() => setSelectedJob(null)}>
          <div className="modal-content" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>{selectedJob.title}</h2>
                <p style={{ color: "var(--primary-light)", fontWeight: 600 }}>{selectedJob.company}</p>
              </div>
              <button className="close-btn" onClick={() => setSelectedJob(null)}>&times;</button>
            </div>

            <div className="job-company-row">
              <JobDates job={selectedJob} />
              <SalaryRange job={selectedJob} />
              <span className="job-pill">📍 {selectedJob.location}</span>
              <span className="job-pill">⏱ {selectedJob.job_type}</span>
              <span className="job-pill">🎓 {selectedJob.min_experience} yrs min experience</span>
            </div>

            <div style={{ margin: "1.25rem 0" }}>
              <h4>Job Description</h4>
              <p style={{ marginTop: "0.5rem", whiteSpace: "pre-line", lineHeight: 1.6 }}>
                {selectedJob.description}
              </p>
            </div>

            <div style={{ margin: "1.25rem 0" }}>
              <h4>Required Canonical Skills</h4>
              <div className="chip-container" style={{ marginTop: "0.5rem" }}>
                {selectedJob.required_skills.map((s) => (
                  <span className="chip" key={s}>{s}</span>
                ))}
              </div>
              <CompanyEmail job={selectedJob} />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "1.5rem" }}>
              {canApply && <ApplyButton job={selectedJob} />}
              <button
                type="button"
                className={savedJobIds.has(selectedJob.id) ? "btn-secondary" : "btn-primary"}
                onClick={() => handleToggleSave(selectedJob.id)}
              >
                {savedJobIds.has(selectedJob.id) ? "★ Saved" : "☆ Save Job"}
              </button>
              <button className="btn-secondary" onClick={() => setSelectedJob(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
