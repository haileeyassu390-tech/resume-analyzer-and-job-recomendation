import React, { useEffect, useState } from "react";
import { getRecommendations, saveJob, unsaveJob, listSavedJobs, submitRecommendationFeedback, trackJobView } from "../api";
import ApplyButton from "./ApplyButton";
import CompanyEmail from "./CompanyEmail";
import SalaryRange from "./SalaryRange";
import JobDates from "./JobDates";
import { useLanguage } from "../LanguageContext";

export default function Recommendations({ resumeId, canApply = true, onSavedChange }) {
  const { t, language } = useLanguage();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [topN, setTopN] = useState(10);
  const [savedJobIds, setSavedJobIds] = useState(new Set());
  const [selectedJobModal, setSelectedJobModal] = useState(null);
  const [feedbackBusyId, setFeedbackBusyId] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState("");

  useEffect(() => {
    if (!resumeId) return;
    loadRecommendations(topN);
    loadSaved();
  }, [resumeId, topN]);

  async function loadRecommendations(n) {
    setLoading(true);
    setError("");
    try {
      const data = await getRecommendations(resumeId, n);
      setItems(data);
    } catch (err) {
      setError(err.message || "Failed to load job recommendations.");
    } finally {
      setLoading(false);
    }
  }

  async function loadSaved() {
    try {
      const saved = await listSavedJobs();
      setSavedJobIds(new Set(saved.map((j) => j.id)));
    } catch {
      // ignore
    }
  }

  async function handleToggleSave(jobId) {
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
      alert(err.message || "Could not update saved job status.");
    }
  }

  async function handleFeedback(jobId, relevant) {
    setFeedbackBusyId(jobId);
    setFeedbackMessage("");
    try {
      await submitRecommendationFeedback(resumeId, jobId, relevant);
      await loadRecommendations(topN);
      setFeedbackMessage(t("Thanks. Your feedback will help tune future rankings."));
    } catch (err) {
      setFeedbackMessage(err.message || "Could not save your feedback.");
    } finally {
      setFeedbackBusyId(null);
    }
  }

  function openJobDetails(job) {
    trackJobView(job.id).catch(() => {});
    setSelectedJobModal(job);
  }

  function translateTip(tip) {
    if (language !== "am") return tip;
    if (tip.startsWith("Add relevant evidence for: ")) return `ለሚከተሉት ክህሎቶች ተዛማጅ ማስረጃ ያክሉ፦ ${tip.slice("Add relevant evidence for: ".length)}`;
    if (tip.startsWith("Highlight projects or responsibilities")) return `ለ${tip.match(/[\d.]+ years/)?.[0] || "የሚፈለገው"} ዓመት ልምድ ዝግጁ መሆንዎን የሚያሳዩ ፕሮጀክቶችን እና ኃላፊነቶችን ያጉሉ።`;
    if (tip.startsWith("Tailor your summary")) return "ማጠቃለያዎን እና የስራ ልምድ ነጥቦችዎን ከዚህ ስራ ኃላፊነቶች እና ቃላት ጋር ያስማሙ።";
    return "ከዚህ ስራ ጋር የሚዛመዱ መለካት የሚችሉ ውጤቶችን በሲቪዎ ውስጥ ያጉሉ።";
  }

  if (loading) {
    return (
      <section className="card" style={{ textAlign: "center", padding: "3rem" }}>
        <span className="spinner" style={{ width: 36, height: 36, marginBottom: "1rem" }}></span>
        <h3>{t("Evaluating Job Opportunities...")}</h3>
        <p>{t("Computing hybrid match score using skill coverage, TF-IDF cosine similarity, and experience fit.")}</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="card" style={{ borderColor: "var(--score-poor-border)" }}>
        <p className="form-error" role="alert">{error}</p>
        <button className="btn-secondary" onClick={() => loadRecommendations(topN)}>
          {t("Retry")}
        </button>
      </section>
    );
  }

  return (
    <section>
      <div className="recommendations-header">
        <div>
          <h2>{t("Personalized Job Matches")}</h2>
          <p>
            {t("Ranked using hybrid matching:")} <strong>55% {t("Skill Coverage")}</strong> + <strong>30% {t("Context Text Similarity")}</strong> + <strong>15% {t("Experience Fit")}</strong>.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span style={{ fontSize: "0.85rem", color: "var(--text-subtle)" }}>{t("Top Results:")}</span>
          <select
            className="form-select"
            style={{ width: "auto", padding: "0.4rem 0.8rem", fontSize: "0.85rem" }}
            value={topN}
            onChange={(e) => setTopN(Number(e.target.value))}
          >
            <option value={5}>Top 5</option>
            <option value={10}>Top 10</option>
            <option value={20}>Top 20</option>
          </select>
        </div>
      </div>
      {items.some((item) => item.ranking_method === "learned_from_feedback") && (
        <p className="feedback-ranker-note">{t("Ranking is tuned using")} {items[0].feedback_samples} {t("of your labeled job matches.")}</p>
      )}
      {feedbackMessage && <p role="status" className="feedback-status">{feedbackMessage}</p>}

      {items.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">💼</div>
          <h3>{t("No matching jobs found")}</h3>
          <p>{t("Make sure the job database contains open positions.")}</p>
        </div>
      ) : (
        <div className="jobs-grid">
          {items.map(({ job, score, skill_match, text_similarity, experience_fit, matched_skills, missing_skills, extra_skills = [], improvement_tips = [], user_feedback }) => {
            const isHigh = score >= 60;
            const isMedium = score >= 40 && score < 60;
            const badgeClass = isHigh ? "high" : isMedium ? "medium" : "low";
            const cardClass = isHigh ? "high-match" : isMedium ? "medium-match" : "";
            const isSaved = savedJobIds.has(job.id);

            return (
              <article className={`card job-card ${cardClass}`} key={job.id}>
                <div>
                  <div className="job-header">
                    <div>
                      <h3 style={{ fontSize: "1.15rem", marginBottom: "0.25rem" }}>{job.title}</h3>
                      <div style={{ color: "var(--primary-light)", fontWeight: 600, fontSize: "0.95rem" }}>
                        {job.company}
                      </div>
                    </div>

                    <div className={`job-score-badge ${badgeClass}`}>
                      <span className="score-percent">{Math.round(score)}%</span>
                        <span className="score-tag">{t("Match")}</span>
                    </div>
                  </div>

                  <div className="job-overall-score" aria-label={`Overall match ${Math.round(score)} percent`}>
                    <div className="breakdown-header"><span>{t("Overall match")}</span><strong>{Math.round(score)}%</strong></div>
                    <div className="progress-bar-bg"><div className="progress-bar-fill" style={{ width: `${Math.max(0, Math.min(100, score))}%` }} /></div>
                  </div>

                  <div className="job-company-row">
                    <JobDates job={job} />
                    <SalaryRange job={job} />
                    <span className="job-pill">📍 {job.location}</span>
                    <span className="job-pill">⏱ {job.job_type}</span>
                    <span className="job-pill">🎓 {job.min_experience} yr min exp</span>
                  </div>

                  {/* 3-Signal Fit Breakdown */}
                  <div className="fit-breakdown">
                    <div>
                      <div className="fit-metric-val">{Math.round(skill_match)}%</div>
                      <div className="fit-metric-lbl">{t("Skill Fit")}</div>
                      <div className="progress-bar-bg"><div className="progress-bar-fill" style={{ width: `${skill_match}%` }} /></div>
                    </div>
                    <div>
                      <div className="fit-metric-val">{Math.round(text_similarity)}%</div>
                      <div className="fit-metric-lbl">{t("Text Sim")}</div>
                      <div className="progress-bar-bg"><div className="progress-bar-fill" style={{ width: `${text_similarity}%` }} /></div>
                    </div>
                    <div>
                      <div className="fit-metric-val">{Math.round(experience_fit)}%</div>
                      <div className="fit-metric-lbl">{t("Exp Fit")}</div>
                      <div className="progress-bar-bg"><div className="progress-bar-fill" style={{ width: `${experience_fit}%` }} /></div>
                    </div>
                  </div>

                  <p style={{ fontSize: "0.9rem", color: "var(--text-muted)", marginBottom: "1rem", lineHeight: 1.4 }}>
                    {job.description.length > 130 ? `${job.description.substring(0, 130)}...` : job.description}
                  </p>

                  <div className="job-skills-section">
                    <div style={{ fontSize: "0.8rem", color: "var(--score-good)", fontWeight: 600, marginBottom: "0.3rem" }}>
                      {t("Matched Skills")} ({matched_skills.length}):
                    </div>
                    <div className="chip-container" style={{ marginBottom: "0.6rem" }}>
                      {matched_skills.length > 0 ? (
                        matched_skills.map((s) => (
                          <span className="chip chip-matched" key={s}>
                            ✓ {s}
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: "0.8rem", color: "var(--text-subtle)" }}>{t("No direct skill match")}</span>
                      )}
                    </div>

                    {missing_skills.length > 0 && (
                      <>
                        <div style={{ fontSize: "0.8rem", color: "var(--score-fair)", fontWeight: 600, marginBottom: "0.3rem" }}>
                          {t("Skills to Learn")} ({missing_skills.length}):
                        </div>
                        <div className="chip-container">
                          {missing_skills.map((s) => (
                            <span className="chip chip-missing" key={s}>
                              + {s}
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                    <div style={{ fontSize: "0.8rem", color: "var(--text-subtle)", fontWeight: 600, margin: "0.6rem 0 0.3rem" }}>
                      {t("Additional profile skills")} ({extra_skills.length}):
                    </div>
                    <div className="chip-container">
                      {extra_skills.length ? extra_skills.map((s) => <span className="chip" key={s}>{s}</span>) : <span style={{ fontSize: "0.8rem", color: "var(--text-subtle)" }}>{t("None")}</span>}
                    </div>
                  </div>
                  <div className="job-improvement-tips">
                    <strong>{t("For this job, improve your resume:")}</strong>
                    <ul>{improvement_tips.map((tip) => <li key={tip}>{translateTip(tip)}</li>)}</ul>
                  </div>
                  <CompanyEmail job={job} />
                </div>

                <div className="job-footer">
                  <div className="job-relevance-feedback" aria-label="Was this recommendation relevant?">
                    <span>{t("Relevant?")}</span>
                    <button type="button" className={user_feedback === true ? "feedback-selected" : "btn-outline"} disabled={feedbackBusyId === job.id} onClick={() => handleFeedback(job.id, true)}>{t("Yes")}</button>
                    <button type="button" className={user_feedback === false ? "feedback-selected" : "btn-outline"} disabled={feedbackBusyId === job.id} onClick={() => handleFeedback(job.id, false)}>{t("No")}</button>
                  </div>
                  {canApply && <ApplyButton job={job} />}
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: "0.85rem", padding: "0.45rem 0.85rem" }}
                    onClick={() => openJobDetails(job)}
                  >
                    View Details
                  </button>

                  <button
                    type="button"
                    className={isSaved ? "btn-secondary" : "btn-primary"}
                    style={{ fontSize: "0.85rem", padding: "0.45rem 0.85rem" }}
                    onClick={() => handleToggleSave(job.id)}
                  >
                    {isSaved ? "★ Saved" : "☆ Save Job"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Job Details Modal */}
      {selectedJobModal && (
        <div className="modal-backdrop" onClick={() => setSelectedJobModal(null)}>
          <div className="modal-content" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>{selectedJobModal.title}</h2>
                <p style={{ color: "var(--primary-light)", fontWeight: 600 }}>{selectedJobModal.company}</p>
              </div>
              <button className="close-btn" onClick={() => setSelectedJobModal(null)}>&times;</button>
            </div>

            <div className="job-company-row">
              <JobDates job={selectedJobModal} />
              <SalaryRange job={selectedJobModal} />
              <span className="job-pill">📍 {selectedJobModal.location}</span>
              <span className="job-pill">⏱ {selectedJobModal.job_type}</span>
              <span className="job-pill">🎓 {selectedJobModal.min_experience} yrs min experience</span>
            </div>

            <div style={{ margin: "1.25rem 0" }}>
              <h4>Job Description</h4>
              <p style={{ marginTop: "0.5rem", whiteSpace: "pre-line", lineHeight: 1.6 }}>
                {selectedJobModal.description}
              </p>
            </div>

            <div style={{ margin: "1.25rem 0" }}>
              <h4>Required Skills</h4>
              <div className="chip-container" style={{ marginTop: "0.5rem" }}>
                {selectedJobModal.required_skills.map((s) => (
                  <span className="chip" key={s}>{s}</span>
                ))}
              </div>
              <CompanyEmail job={selectedJobModal} />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "1.5rem" }}>
              {canApply && <ApplyButton job={selectedJobModal} />}
              <button
                type="button"
                className={savedJobIds.has(selectedJobModal.id) ? "btn-secondary" : "btn-primary"}
                onClick={() => handleToggleSave(selectedJobModal.id)}
              >
                {savedJobIds.has(selectedJobModal.id) ? "★ Saved in Portfolio" : "☆ Save Job"}
              </button>
              <button className="btn-secondary" onClick={() => setSelectedJobModal(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
