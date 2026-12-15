import React, { useEffect, useState } from "react";
import { listSavedJobs, unsaveJob, trackJobView } from "../api";
import ApplyButton from "./ApplyButton";
import CompanyEmail from "./CompanyEmail";
import SalaryRange from "./SalaryRange";
import JobDates from "./JobDates";
import { useLanguage } from "../LanguageContext";

export default function SavedJobs({ canApply = true, onSavedChange, onGoToAnalyzer }) {
  const { t } = useLanguage();
  const [savedJobs, setSavedJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedJob, setSelectedJob] = useState(null);

  useEffect(() => {
    loadSaved();
  }, []);

  async function loadSaved() {
    setLoading(true);
    try {
      const data = await listSavedJobs();
      setSavedJobs(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  function openJobDetails(job) {
    trackJobView(job.id).catch(() => {});
    setSelectedJob(job);
  }

  async function handleRemove(jobId) {
    try {
      await unsaveJob(jobId);
      setSavedJobs((prev) => prev.filter((j) => j.id !== jobId));
      if (onSavedChange) onSavedChange();
    } catch (err) {
      alert(err.message || "Failed to remove saved job.");
    }
  }

  if (loading) {
    return (
      <section className="card" style={{ textAlign: "center", padding: "3rem" }}>
        <span className="spinner" style={{ width: 32, height: 32, marginBottom: "1rem" }}></span>
        <p>{t("Loading your saved positions...")}</p>
      </section>
    );
  }

  return (
    <section>
      <div className="card" style={{ marginBottom: "2rem" }}>
        <h2>{t("Bookmarked Job Opportunities")}</h2>
        <p>{t("Jobs you have saved for future application or skill gap preparation.")}</p>
      </div>

      {savedJobs.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">⭐</div>
          <h3>{t("No saved jobs yet")}</h3>
          <p>{t("Explore recommended jobs or browse open positions to bookmark them here.")}</p>
          <button className="btn-primary" style={{ marginTop: "1rem" }} onClick={onGoToAnalyzer}>
            {t("Go to Resume Analyzer")}
          </button>
        </div>
      ) : (
        <div className="jobs-grid">
          {savedJobs.map((job) => (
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
                  {job.description.length > 130 ? `${job.description.substring(0, 130)}...` : job.description}
                </p>

                <div className="job-skills-section">
                  <div style={{ fontSize: "0.8rem", color: "var(--text-subtle)", fontWeight: 600, marginBottom: "0.3rem" }}>
                      {t("Required Skills:")}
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
                  onClick={() => openJobDetails(job)}
                >
                  {t("View Details")}
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  style={{ fontSize: "0.85rem", padding: "0.45rem 0.85rem" }}
                  onClick={() => handleRemove(job.id)}
                >
                  {t("Remove")}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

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
              <h4>Required Skills</h4>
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
                className="btn-danger"
                onClick={() => {
                  handleRemove(selectedJob.id);
                  setSelectedJob(null);
                }}
              >
                {t("Remove from Saved")}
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
