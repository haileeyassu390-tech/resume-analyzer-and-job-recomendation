import React, { useEffect, useState } from "react";
import { useLanguage } from "../LanguageContext";
import { createJob, deleteJob, listJobs, updateJob } from "../api";

export default function AdminJobs() {
  const { t } = useLanguage();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [form, setForm] = useState({
    title: "",
    company: "",
    company_email: "",
    location: "Remote",
    job_type: "Full-time",
    min_experience: 1,
    salary_min: "",
    salary_max: "",
    description: "",
    required_skills: "",
  });

  useEffect(() => {
    loadJobs();
  }, []);

  async function loadJobs() {
    setLoading(true);
    try {
      const data = await listJobs();
      setJobs(data);
    } catch (err) {
      setError(err.message || "Failed to load jobs.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!form.title.trim() || !form.company.trim() || !form.company_email.trim() || !form.description.trim()) {
      return setError("Title, Company, Company Email, and Description are required fields.");
    }

    const skillsArray = form.required_skills
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    setSubmitting(true);
    try {
      const jobData = {
        title: form.title.trim(),
        company: form.company.trim(),
        company_email: form.company_email.trim(),
        location: form.location.trim() || "Remote",
        job_type: form.job_type,
        min_experience: Number(form.min_experience) || 0,
        salary_min: form.salary_min === "" ? null : Number(form.salary_min),
        salary_max: form.salary_max === "" ? null : Number(form.salary_max),
        description: form.description.trim(),
        required_skills: skillsArray,
      };

      if (editingJob) {
        await updateJob(editingJob.id, jobData);
      } else {
        await createJob(jobData);
      }

      setSuccess(editingJob ? "Job updated successfully." : "Job successfully posted and indexed for recommendation!");
      setShowCreateModal(false);
      setEditingJob(null);
      setForm({
        title: "",
        company: "",
        company_email: "",
        location: "Remote",
        job_type: "Full-time",
        min_experience: 1,
        salary_min: "",
        salary_max: "",
        description: "",
        required_skills: "",
      });
      await loadJobs();
    } catch (err) {
      setError(err.message || "Failed to create job.");
    } finally {
      setSubmitting(false);
    }
  }

  function openCreateModal() {
    setEditingJob(null);
    setError("");
    setForm({
      title: "",
      company: "",
      company_email: "",
      location: "Remote",
      job_type: "Full-time",
      min_experience: 1,
      salary_min: "",
      salary_max: "",
      description: "",
      required_skills: "",
    });
    setShowCreateModal(true);
  }

  function openEditModal(job) {
    setEditingJob(job);
    setError("");
    setForm({
      title: job.title || "",
      company: job.company || "",
      company_email: job.company_email || "",
      location: job.location || "Remote",
      job_type: job.job_type || "Full-time",
      min_experience: job.min_experience ?? 0,
      salary_min: job.salary_min ?? "",
      salary_max: job.salary_max ?? "",
      description: job.description || "",
      required_skills: (job.required_skills || []).join(", "),
    });
    setShowCreateModal(true);
  }

  function closeFormModal() {
    setShowCreateModal(false);
    setEditingJob(null);
  }

  async function handleDelete(jobId, jobTitle) {
    if (!window.confirm(`Are you sure you want to delete "${jobTitle}"?`)) return;
    try {
      await deleteJob(jobId);
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      setSuccess(`Job "${jobTitle}" was deleted.`);
    } catch (err) {
      setError(err.message || "Failed to delete job.");
    }
  }

  return (
    <section>
      <div className="card" style={{ marginBottom: "2rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h2>{t("Administrator Job Management Portal")}</h2>
          <p>{t("Create, inspect, and manage corporate vacancies across the recommendation corpus.")}</p>
        </div>
        <button className="btn-primary" onClick={openCreateModal}>
          {t("+ Post New Job")}
        </button>
      </div>

      {error && <div className="form-error" role="alert">{error}</div>}
      {success && (
        <div className="form-error" style={{ background: "var(--score-good-bg)", borderColor: "var(--score-good-border)", color: "var(--score-good)" }}>
          {success}
        </div>
      )}

      {loading ? (
        <div className="card" style={{ textAlign: "center", padding: "3rem" }}>
          <span className="spinner" style={{ width: 32, height: 32, marginBottom: "1rem" }}></span>
          <p>{t("Loading catalog...")}</p>
        </div>
      ) : (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "1rem" }}>
            <h3>{t("Active Listings")} ({jobs.length})</h3>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)", textAlign: "left", color: "var(--text-subtle)" }}>
                  <th style={{ padding: "0.75rem" }}>{t("Title")}</th>
                  <th style={{ padding: "0.75rem" }}>{t("Company")}</th>
                  <th style={{ padding: "0.75rem" }}>{t("Location")}</th>
                  <th style={{ padding: "0.75rem" }}>{t("Posted")}</th>
                  <th style={{ padding: "0.75rem" }}>{t("Min Exp")}</th>
                  <th style={{ padding: "0.75rem" }}>{t("Salary Scale (ETB/month)")}</th>
                  <th style={{ padding: "0.75rem" }}>{t("Required Skills")}</th>
                  <th style={{ padding: "0.75rem", textAlign: "right" }}>{t("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                    <td style={{ padding: "0.75rem", fontWeight: 600, color: "var(--text-bright)" }}>
                      {job.title}
                    </td>
                    <td style={{ padding: "0.75rem" }}>{job.company}</td>
                    <td style={{ padding: "0.75rem" }}>{job.location}</td>
                    <td style={{ padding: "0.75rem" }}>{job.created_at ? new Date(job.created_at).toLocaleDateString("en-ET") : "—"}</td>
                    <td style={{ padding: "0.75rem" }}>{job.min_experience} yr(s)</td>
                    <td style={{ padding: "0.75rem" }}>
                      {job.salary_min != null || job.salary_max != null
                        ? `${job.salary_min != null ? Number(job.salary_min).toLocaleString() : "—"} – ${job.salary_max != null ? Number(job.salary_max).toLocaleString() : "—"} ETB`
                        : "Not specified"}
                    </td>
                    <td style={{ padding: "0.75rem" }}>
                      <div className="chip-container" style={{ gap: "0.25rem" }}>
                        {job.required_skills && job.required_skills.slice(0, 4).map((s) => (
                          <span key={s} className="chip" style={{ fontSize: "0.75rem", padding: "0.15rem 0.45rem" }}>
                            {s}
                          </span>
                        ))}
                        {job.required_skills && job.required_skills.length > 4 && (
                          <span style={{ fontSize: "0.75rem", color: "var(--text-subtle)", alignSelf: "center" }}>
                            +{job.required_skills.length - 4} more
                          </span>
                        )}
                      </div>
                      {job.company_email && (
                        <a href={`mailto:${job.company_email}`} style={{ display: "inline-block", marginTop: "0.5rem", color: "var(--primary-light)" }}>
                          {job.company_email}
                        </a>
                      )}
                    </td>
                    <td style={{ padding: "0.75rem", textAlign: "right" }}>
                      <button
                        className="btn-secondary"
                        style={{ fontSize: "0.8rem", padding: "0.3rem 0.6rem", marginRight: "0.5rem" }}
                        onClick={() => openEditModal(job)}
                      >
                        {t("Edit")}
                      </button>
                      <button
                        className="btn-danger"
                        style={{ fontSize: "0.8rem", padding: "0.3rem 0.6rem" }}
                        onClick={() => handleDelete(job.id, job.title)}
                      >
                        {t("Delete")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create or Edit Job Modal */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={closeFormModal}>
          <div className="modal-content" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingJob ? t("Edit Job Posting") : t("Post a New Job Opportunity")}</h2>
              <button className="close-btn" onClick={closeFormModal}>&times;</button>
            </div>

            <form onSubmit={handleCreate}>
              <div className="form-group">
                  <label className="form-label">{t("Job Title")}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Senior Backend Engineer"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                <div className="form-group">
                  <label className="form-label">{t("Company")}</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Acme Tech"
                    value={form.company}
                    onChange={(e) => setForm({ ...form, company: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{t("Location")}</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Addis Ababa or Remote"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                <div className="form-group">
                  <label className="form-label">{t("Minimum Monthly Salary (ETB)")}</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    className="form-input"
                    placeholder="e.g. 15000"
                    value={form.salary_min}
                    onChange={(e) => setForm({ ...form, salary_min: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{t("Maximum Monthly Salary (ETB)")}</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    className="form-input"
                    placeholder="e.g. 30000"
                    value={form.salary_max}
                    onChange={(e) => setForm({ ...form, salary_max: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                <div className="form-group">
                  <label className="form-label">{t("Job Type")}</label>
                  <select
                    className="form-select"
                    value={form.job_type}
                    onChange={(e) => setForm({ ...form, job_type: e.target.value })}
                  >
                    <option value="Full-time">Full-time</option>
                    <option value="Contract">Contract</option>
                    <option value="Part-time">Part-time</option>
                    <option value="Internship">Internship</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">{t("Min Experience (Years)")}</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    className="form-input"
                    value={form.min_experience}
                    onChange={(e) => setForm({ ...form, min_experience: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">{t("Job Description")}</label>
                <textarea
                  className="form-textarea"
                  rows={4}
                  placeholder="Detail the key responsibilities, qualifications, and project domain..."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">{t("Required Skills (Comma separated)")}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. python, fastapi, docker, postgresql, git"
                  value={form.required_skills}
                  onChange={(e) => setForm({ ...form, required_skills: e.target.value })}
                />
                <span style={{ fontSize: "0.75rem", color: "var(--text-subtle)", marginTop: "0.25rem", display: "block" }}>
                  {t("Skills are normalized to the canonical vocabulary. The job title and description are also parsed for known skills and explicit experience requirements.")}
                </span>
              </div>

              <div className="form-group">
                <label className="form-label">{t("Company Email")}</label>
                <input
                  type="email"
                  className="form-input"
                  placeholder="e.g. careers@company.com"
                  value={form.company_email}
                  onChange={(e) => setForm({ ...form, company_email: e.target.value })}
                  required
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "1.5rem" }}>
                <button type="button" className="btn-secondary" onClick={closeFormModal}>
                  {t("Cancel")}
                </button>
                <button type="submit" className="btn-primary" disabled={submitting}>
                  {submitting ? <span className="spinner"></span> : editingJob ? t("Save Changes") : t("Save Job")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
