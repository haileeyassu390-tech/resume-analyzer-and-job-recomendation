import React, { useEffect, useMemo, useState } from "react";
import {
  createBuilderResume, deleteBuilderResume, duplicateBuilderResume, downloadBuilderExport,
  importBuilderResume, listBuilderResumes, listBuilderTemplates, listResumes,
  listBuilderVersions, requestResumeAI, restoreBuilderVersion, saveBuilderVersion,
  updateBuilderResume, listJobs, getRecommendations, getBuilderAIConsent, updateBuilderAIConsent,
} from "../api";

const EMPTY = {
  title: "My Resume", professional_title: "", personal_information: { full_name: "", email: "", phone: "", city: "", country: "", linkedin: "", github: "", portfolio: "", website: "" },
  professional_summary: "", education: [], experience: [], skills: [], projects: [], certifications: [], languages: [], additional_sections: [],
  section_order: ["Professional Summary", "Experience", "Education", "Skills", "Projects", "Certifications", "Languages"],
  template_id: null, appearance: { accent: "#2563eb", font_size: 10, font_family: "Arial" }, source_resume_id: null,
};
const STEPS = ["Personal", "Summary", "Experience", "Education", "Skills", "Projects", "Certifications", "Languages", "Additional", "Template", "Preview"];
const LISTS = {
  Experience: ["role", "company", "location", "start_date", "end_date", "currently_working", "description", "achievements"],
  Education: ["institution", "degree", "field", "location", "start_year", "graduation_year", "grade", "description"],
  Skills: ["name", "category"],
  Projects: ["name", "role", "description", "technologies", "url", "github", "achievements"],
  Certifications: ["name", "organization", "issue_date", "expiration_date", "credential_url"],
  Languages: ["name", "proficiency"],
  Additional: ["title", "content"],
};
const FIELD_LABELS = {
  full_name: "Full name", professional_title: "Professional title", email: "Email", phone: "Phone", city: "City", country: "Country",
  linkedin: "LinkedIn URL", github: "GitHub URL", portfolio: "Portfolio URL", website: "Professional website",
  role: "Job title", company: "Company", location: "Location", start_date: "Start date", end_date: "End date", currently_working: "Currently working here",
  description: "Description", achievements: "Achievements (one per line)", institution: "Institution", degree: "Degree", field: "Field of study",
  start_year: "Start year", graduation_year: "Graduation year", grade: "Grade or GPA (optional)", name: "Name", category: "Category",
  technologies: "Technologies used", url: "Project URL", issue_date: "Issue date", expiration_date: "Expiration date", organization: "Issuing organization",
  credential_url: "Credential URL", proficiency: "Proficiency level", title: "Section title", content: "Content", github_url: "GitHub URL",
};

function blankItem(section) { return Object.fromEntries(LISTS[section].map((field) => [field, field === "currently_working" ? false : ""])); }
function completeScore(resume) {
  const personal = resume.personal_information || {};
  const completed = [personal.full_name, personal.email, personal.city, personal.country, resume.professional_title,
    resume.professional_summary, resume.experience?.length, resume.education?.length, resume.skills?.length].filter(Boolean).length;
  return Math.round(completed / 9 * 100);
}

export default function ResumeBuilder({ user }) {
  const [resumes, setResumes] = useState([]);
  const [analyses, setAnalyses] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [draft, setDraft] = useState(null);
  const [step, setStep] = useState("home");
  const [versions, setVersions] = useState([]);
  const [selectedJob, setSelectedJob] = useState("");
  const [aiConsentState, setAiConsentState] = useState(null);
  const [showAIConsentDialog, setShowAIConsentDialog] = useState(false);
  const [aiConsentChecked, setAIConsentChecked] = useState(false);
  const [pendingAIAction, setPendingAIAction] = useState(null);
  const [consentBusy, setConsentBusy] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const sectionNames = useMemo(() => ["Professional Summary", "Experience", "Education", "Skills", "Projects", "Certifications", "Languages", ...(draft?.additional_sections || []).map((item) => item.title || "Additional")], [draft]);

  async function load() {
    setBusy(true); setError("");
    try {
      const [saved, sources, templatesResponse, jobsResponse, consentState] = await Promise.all([
        listBuilderResumes(), listResumes(), listBuilderTemplates(), listJobs("", 0, 100),
        getBuilderAIConsent().catch((err) => ({ status: "unavailable", error: err.message })),
      ]);
      const recommendationLists = await Promise.all(sources.slice(0, 1).map((source) => getRecommendations(source.id).catch(() => [])));
      const recommended = new Map();
      recommendationLists.flat().forEach((item) => recommended.set(item.job.id, { ...item.job, score: item.score }));
      setResumes(saved); setAnalyses(sources); setTemplates(templatesResponse); setJobs(recommended.size ? [...recommended.values()] : jobsResponse); setAiConsentState(consentState);
    } catch (err) { setError(err.message || "Could not load resume builder data."); }
    finally { setBusy(false); }
  }
  useEffect(() => { load(); }, []);

  function update(patch) { setDraft((previous) => ({ ...previous, ...patch })); }
  function startNew() { const defaultTemplate = templates.find((template) => template.is_default); setDraft({ ...EMPTY, template_id: defaultTemplate?.id || null, appearance: { ...EMPTY.appearance, accent: defaultTemplate?.template_configuration?.accent || EMPTY.appearance.accent, font_family: defaultTemplate?.template_configuration?.font_family || EMPTY.appearance.font_family }, personal_information: { ...EMPTY.personal_information, full_name: user?.full_name || "", email: user?.email || "" } }); setStep(STEPS[0]); setMessage(""); setAiSuggestion(""); }
  function editResume(resume) { setDraft({ ...EMPTY, ...resume, personal_information: { ...EMPTY.personal_information, ...(resume.personal_information || {}) }, appearance: { ...EMPTY.appearance, ...(resume.appearance || {}) } }); setStep(STEPS[0]); setMessage(""); setAiSuggestion(""); }

  async function persist() {
    if (!draft) return null;
    setBusy(true); setError("");
    try {
      const payload = { ...draft, completion_percentage: completeScore(draft) };
      const saved = draft.id ? await updateBuilderResume(draft.id, payload) : await createBuilderResume(payload);
      setDraft(saved); setResumes((current) => [saved, ...current.filter((resume) => resume.id !== saved.id)].sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)));
      setMessage("Resume saved.");
      return saved;
    } catch (err) { setError(err.message || "Could not save this resume."); return null; }
    finally { setBusy(false); }
  }

  async function createFromAnalysis(id) {
    setBusy(true); setError("");
    try { const created = await importBuilderResume(id); setResumes((items) => [created, ...items]); editResume(created); setMessage("Resume imported. Review the extracted details before exporting."); }
    catch (err) { setError(err.message || "Could not import that analyzed resume."); }
    finally { setBusy(false); }
  }

  async function duplicate(resume) {
    try { const copy = await duplicateBuilderResume(resume.id); setResumes((items) => [copy, ...items]); editResume(copy); setMessage("Resume duplicated."); }
    catch (err) { setError(err.message); }
  }
  async function remove(resume) {
    if (!window.confirm(`Delete “${resume.title}” and its saved versions?`)) return;
    try { await deleteBuilderResume(resume.id); setResumes((items) => items.filter((item) => item.id !== resume.id)); setMessage("Resume deleted."); }
    catch (err) { setError(err.message); }
  }
  async function exportDocument(format) {
    const saved = await persist();
    if (saved) {
      try { await downloadBuilderExport(saved.id, format); setMessage(`${format.toUpperCase()} downloaded.`); }
      catch (err) { setError(err.message); }
    }
  }
  async function saveVersion() {
    const saved = await persist();
    if (!saved) return;
    try { await saveBuilderVersion(saved.id, "Saved from resume editor"); setVersions(await listBuilderVersions(saved.id)); setMessage("Version saved."); }
    catch (err) { setError(err.message); }
  }
  async function openVersions() {
    const saved = await persist();
    if (!saved) return;
    try { setVersions(await listBuilderVersions(saved.id)); setStep("Versions"); }
    catch (err) { setError(err.message); }
  }
  async function restore(version) {
    try { const restored = await restoreBuilderVersion(draft.id, version.id); setDraft(restored); setStep(STEPS[0]); setMessage(`Restored version ${version.version_number}.`); }
    catch (err) { setError(err.message); }
  }
  async function executeAI(action) {
    const saved = draft.id ? draft : await persist();
    if (!saved) return;
    setBusy(true); setError("");
    try {
      const response = await requestResumeAI(action.endpoint, {
        operation: action.operation, content: action.content, resume_id: saved.id,
        facts: draft, job_id: selectedJob ? Number(selectedJob) : null,
      });
      setAiSuggestion(response.suggestion || "");
    } catch (err) {
      if (err.code === "external_ai_consent_required" || err.code === "ai_consent_policy_expired") {
        const current = await getBuilderAIConsent().catch(() => ({ status: "unavailable", error: err.message }));
        setAiConsentState(current); setPendingAIAction(action); setAIConsentChecked(false); setShowAIConsentDialog(true);
      } else setError(err.message || "AI suggestion could not be generated.");
    } finally { setBusy(false); }
  }

  async function askAI(endpoint, operation, content = "") {
    setError(""); setAiSuggestion("");
    const action = { endpoint, operation, content };
    try {
      const current = await getBuilderAIConsent();
      setAiConsentState(current);
      if (!current.provider_available) {
        setError(current.provider_error || "AI writing is unavailable. Ask an administrator to check the selected provider configuration.");
        return;
      }
      if (current.processing_mode === "local" || current.consented) {
        await executeAI(action);
        return;
      }
      setPendingAIAction(action); setAIConsentChecked(false); setShowAIConsentDialog(true);
    } catch (err) { setError(err.message || "Could not check the current AI consent status. No resume information was sent."); }
  }

  function openAIConsentDialog() {
    setPendingAIAction(null); setAIConsentChecked(false); setShowAIConsentDialog(true);
  }

  async function continueWithAIConsent() {
    if (!aiConsentChecked || !aiConsentState?.policy_version) return;
    setConsentBusy(true); setError("");
    try {
      const updated = await updateBuilderAIConsent(true, aiConsentState.policy_version);
      setAiConsentState(updated); setShowAIConsentDialog(false);
      const action = pendingAIAction; setPendingAIAction(null);
      if (action) await executeAI(action);
    } catch (err) {
      if (err.code === "ai_consent_policy_expired") {
        const current = await getBuilderAIConsent().catch(() => null);
        if (current) setAiConsentState(current);
        setAIConsentChecked(false);
      }
      setError(err.message || "Your consent could not be saved. No external AI request was sent.");
    } finally { setConsentBusy(false); }
  }

  async function declineAIConsent() {
    setConsentBusy(true); setShowAIConsentDialog(false); setPendingAIAction(null); setAIConsentChecked(false);
    try {
      const current = aiConsentState?.policy_version ? aiConsentState : await getBuilderAIConsent();
      const updated = await updateBuilderAIConsent(false, current.policy_version);
      setAiConsentState(updated); setMessage("External AI consent declined. Your resume was not sent to the provider.");
    } catch (err) {
      setError(`Consent was not saved: ${err.message}. No external AI request was sent.`);
    } finally { setConsentBusy(false); }
  }

  async function withdrawAIConsent() {
    setConsentBusy(true); setError("");
    try {
      const current = await getBuilderAIConsent();
      const updated = await updateBuilderAIConsent(false, current.policy_version);
      setAiConsentState(updated); setMessage("External AI consent withdrawn. Future external AI requests are blocked until you consent again.");
    } catch (err) { setError(`Could not withdraw external AI consent: ${err.message}`); }
    finally { setConsentBusy(false); }
  }
  function acceptAISummary() { update({ professional_summary: aiSuggestion }); setAiSuggestion(""); setMessage("Suggestion added to the draft. Save to keep it."); }

  if (!draft) return (
    <section className="dashboard-page resume-builder-page">
      <header className="dashboard-page-heading"><div><span className="dashboard-eyebrow">CAREER DOCUMENTS</span><h1>AI Resume Builder</h1><p>Create, organize, and export tailored resume versions from your confirmed experience.</p></div><button className="btn-primary" type="button" onClick={startNew}>＋ Create new resume</button></header>
      {error && <div className="dashboard-error" role="alert">{error}</div>}{message && <div className="builder-notice" role="status">{message}</div>}
      {analyses.length > 0 && <section className="dashboard-panel builder-import-panel"><div><h2>Import an analyzed resume</h2><p>Bring in extracted details, then review and correct them before use.</p></div><div className="builder-import-options">{analyses.map((item) => <button className="btn-outline" type="button" key={item.id} disabled={busy} onClick={() => createFromAnalysis(item.id)}>Import {item.filename}</button>)}</div></section>}
      <div className="dashboard-section-heading"><div><h2>My Resumes</h2><p>{resumes.length} saved {resumes.length === 1 ? "resume" : "resumes"}</p></div></div>
      {busy && !resumes.length ? <div className="dashboard-panel dashboard-loading">Loading saved resumes…</div> : resumes.length ? <div className="builder-resume-grid">{resumes.map((resume) => {
        const template = templates.find((item) => item.id === resume.template_id);
        return <article className="dashboard-panel builder-resume-card" key={resume.id}><div className="builder-card-top"><span className="builder-file-icon" aria-hidden="true">▤</span><span className="dashboard-status">{completeScore(resume)}% complete</span></div><h3>{resume.title}</h3><p>{template?.template_name || "Modern Professional"} · Updated {new Date(resume.updated_at).toLocaleDateString()}</p><div className="dashboard-progress"><i style={{ width: `${completeScore(resume)}%` }} /></div><div className="builder-card-actions"><button className="btn-outline btn-compact" type="button" onClick={() => editResume(resume)}>Preview / Edit</button><button className="btn-secondary btn-compact" type="button" onClick={() => duplicate(resume)}>Duplicate</button><button className="btn-secondary btn-compact" type="button" onClick={() => downloadBuilderExport(resume.id, "pdf").catch((err) => setError(err.message))}>PDF</button><button className="btn-secondary btn-compact" type="button" onClick={() => downloadBuilderExport(resume.id, "docx").catch((err) => setError(err.message))}>DOCX</button><button className="btn-secondary btn-compact" type="button" onClick={() => remove(resume)}>Delete</button></div></article>;
      })}</div> : <div className="dashboard-panel builder-empty"><span aria-hidden="true">▤</span><h3>Your resume workspace is ready</h3><p>Start a resume from scratch or import details from one of your analyzed resumes.</p><button className="btn-primary" type="button" onClick={startNew}>Create your first resume</button></div>}
    </section>
  );

  const p = draft.personal_information || {};
  const selectedJobRecord = jobs.find((job) => String(job.id) === String(selectedJob));
  const confirmedSkills = (draft.skills || []).map((skill) => String(skill.name || "").toLowerCase());
  const matchedJobSkills = (selectedJobRecord?.required_skills || []).filter((skill) => confirmedSkills.includes(String(skill).toLowerCase()));
  const missingJobSkills = (selectedJobRecord?.required_skills || []).filter((skill) => !confirmedSkills.includes(String(skill).toLowerCase()));
  const listKey = { Experience: "experience", Education: "education", Skills: "skills", Projects: "projects", Certifications: "certifications", Languages: "languages", Additional: "additional_sections" };
  function addItem(section) { const key = listKey[section]; update({ [key]: [...(draft[key] || []), blankItem(section)] }); }
  function updateItem(section, index, field, value) { const key = listKey[section]; update({ [key]: draft[key].map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item) }); }
  function removeItem(section, index) { const key = listKey[section]; update({ [key]: draft[key].filter((_, itemIndex) => itemIndex !== index) }); }
  function renderList(section) {
    const key = listKey[section]; const items = draft[key] || [];
    const addLabel = section === "Additional" ? "section" : section === "Experience" ? "experience" : section === "Education" ? "education" : section.slice(0, -1).toLowerCase();
    return <div className="builder-list-editor">{items.map((item, index) => <fieldset className="builder-entry" key={`${section}-${index}`}><legend>{section === "Additional" ? item.title || `Section ${index + 1}` : `${section} ${index + 1}`}</legend><button className="btn-danger btn-compact builder-remove-entry" type="button" onClick={() => removeItem(section, index)}>Remove</button><div className="builder-form-grid">{LISTS[section].map((field) => <label className={["description", "achievements", "content", "currently_working"].includes(field) ? "span-two" : ""} key={field}>{FIELD_LABELS[field] || field}<Field field={field} value={item[field] ?? ""} onChange={(value) => updateItem(section, index, field, value)} /></label>)}</div></fieldset>)}<button type="button" className="btn-outline" onClick={() => addItem(section)}>＋ Add {addLabel}</button></div>;
  }
  function moveSection(label, direction) { const order = [...(draft.section_order || []), ...sectionNames.filter((name) => !(draft.section_order || []).includes(name))]; const index = order.indexOf(label); const target = index + direction; if (index < 0 || target < 0 || target >= order.length) return; [order[index], order[target]] = [order[target], order[index]]; update({ section_order: order }); }
  function renderPreview() {
    const sections = {
      "Professional Summary": draft.professional_summary && <p>{draft.professional_summary}</p>,
      Experience: (draft.experience || []).map((item, index) => <div className="builder-preview-entry" key={index}><strong>{item.role} {item.company && `· ${item.company}`}</strong><small>{[item.location, item.start_date, item.currently_working ? "Present" : item.end_date].filter(Boolean).join(" · ")}</small><p>{item.description}</p>{item.achievements && <p>{item.achievements}</p>}</div>),
      Education: (draft.education || []).map((item, index) => <div className="builder-preview-entry" key={index}><strong>{[item.degree, item.field].filter(Boolean).join(" · ")}</strong><small>{[item.institution, item.location, item.start_year, item.graduation_year].filter(Boolean).join(" · ")}</small><p>{[item.grade, item.description].filter(Boolean).join(" · ")}</p></div>),
      Skills: (draft.skills || []).length ? <div className="builder-preview-skills">{draft.skills.map((item, index) => <span key={index}>{item.name}{item.category ? ` · ${item.category}` : ""}</span>)}</div> : null,
      Projects: (draft.projects || []).map((item, index) => <div className="builder-preview-entry" key={index}><strong>{item.name} {item.role && `· ${item.role}`}</strong><p>{item.description}</p><small>{[item.technologies, item.url, item.github].filter(Boolean).join(" · ")}</small>{item.achievements && <p>{item.achievements}</p>}</div>),
      Certifications: (draft.certifications || []).map((item, index) => <div className="builder-preview-entry" key={index}><strong>{item.name}</strong><small>{[item.organization, item.issue_date, item.expiration_date, item.credential_url].filter(Boolean).join(" · ")}</small></div>),
      Languages: (draft.languages || []).map((item, index) => <div className="builder-preview-entry" key={index}><strong>{item.name}</strong><small>{item.proficiency}</small></div>),
    };
    (draft.additional_sections || []).forEach((item, index) => { if (item.title && item.content) sections[item.title] = <p key={index}>{item.content}</p>; });
    const hasSection = (label) => Array.isArray(sections[label]) ? sections[label].length > 0 : Boolean(sections[label]);
    const storedOrder = draft.section_order || [];
    const order = [...storedOrder.filter(hasSection), ...Object.keys(sections).filter((label) => !storedOrder.includes(label) && hasSection(label))];
    const templateConfig = templates.find((template) => template.id === draft.template_id)?.template_configuration || {};
    const layout = templateConfig.layout || "single";
    return <article className={`resume-paper${layout === "two-column" ? " two-column" : ""}`} style={{ "--resume-accent": draft.appearance?.accent || "#2563eb", "--resume-font-size": `${draft.appearance?.font_size || 10}pt`, "--resume-font": draft.appearance?.font_family || "Arial", "--resume-header-align": templateConfig.header_alignment || "center" }}>
      <header className="resume-paper-heading"><h1>{p.full_name || "Your name"}</h1><h2>{p.professional_title || draft.professional_title || "Professional title"}</h2><div>{["email", "phone", "city", "country", "linkedin", "github", "portfolio", "website"].filter((key) => p[key] && p[`show_${key}`] !== false).map((key) => <span key={key}>{p[key]}</span>)}</div></header>
      {order.map((label) => hasSection(label) ? <section className="resume-paper-section" key={label}><h3>{label}</h3>{sections[label]}</section> : null)}
    </article>;
  }

  return <section className="dashboard-page resume-builder-page">
    <header className="dashboard-page-heading"><div><span className="dashboard-eyebrow">RESUME EDITOR · {draft.id ? "SAVED DRAFT" : "NEW DRAFT"}</span><h1>{draft.id ? draft.title : "Create a resume"}</h1><p>Complete the sections you need. All content stays editable and AI suggestions require your approval.</p></div><div className="builder-header-actions"><button type="button" className="btn-secondary" onClick={() => { setDraft(null); setStep("home"); setAiSuggestion(""); }}>My resumes</button><button type="button" className="btn-primary" disabled={busy} onClick={persist}>{busy ? "Saving…" : "Save resume"}</button></div></header>
    {error && <div className="dashboard-error" role="alert">{error}</div>}{message && <div className="builder-notice" role="status">{message}</div>}
    <div className="builder-workspace"><aside className="dashboard-panel builder-stepper"><strong>Completion</strong><div className="builder-completion"><div className="dashboard-progress"><i style={{ width: `${completeScore(draft)}%` }} /></div><span>{completeScore(draft)}%</span></div>{STEPS.map((item, index) => <button type="button" key={item} className={step === item ? "selected" : ""} onClick={() => setStep(item)}><span>{String(index + 1).padStart(2, "0")}</span>{item}</button>)}<button type="button" className={step === "Versions" ? "selected" : ""} onClick={openVersions}>Version history</button></aside>
      <div className="dashboard-panel builder-editor-panel">
        <div className="builder-section-heading"><div><h2>{step}</h2><p>Changes appear in the preview as you edit.</p></div>{step !== "Preview" && step !== "Versions" && <span className="builder-step-count">Step {STEPS.indexOf(step) + 1} of {STEPS.length}</span>}</div>
        {step === "Personal" && <div className="builder-form-grid"><label>Resume title<input className="form-input" value={draft.title} onChange={(event) => update({ title: event.target.value })} /></label><label>Professional title<Field field="professional_title" value={p.professional_title || draft.professional_title} onChange={(value) => { update({ professional_title: value, personal_information: { ...p, professional_title: value } }); }} /></label>{["full_name", "email", "phone", "city", "country", "linkedin", "github", "portfolio", "website"].map((key) => <label key={key}>{FIELD_LABELS[key]}<input className="form-input" value={p[key] || ""} onChange={(event) => update({ personal_information: { ...p, [key]: event.target.value } })} />{key !== "full_name" && <span className="builder-checkbox"><input type="checkbox" checked={p[`show_${key}`] !== false} onChange={(event) => update({ personal_information: { ...p, [`show_${key}`]: event.target.checked } })} /> Show on exported resume</span>}</label>)}</div>}
        {step === "Summary" && <><label className="builder-full-label">Professional summary<textarea className="form-textarea builder-summary" value={draft.professional_summary} onChange={(event) => update({ professional_summary: event.target.value })} placeholder="Summarize your focus, experience, and strengths using facts you can support." /></label><div className="builder-ai-actions"><button className="btn-outline" type="button" disabled={busy} onClick={() => askAI("generate-summary", "generate_summary")}>Generate summary</button><button className="btn-outline" type="button" disabled={busy} onClick={() => askAI("improve-content", "improve_summary", draft.professional_summary)}>Improve summary</button><button className="btn-outline" type="button" disabled={busy} onClick={() => askAI("improve-content", "correct_grammar", draft.professional_summary)}>Correct grammar</button><button className="btn-outline" type="button" disabled={busy} onClick={() => askAI("improve-content", "shorten", draft.professional_summary)}>Shorten</button></div><AIConsentStatus state={aiConsentState} busy={consentBusy} onOpen={openAIConsentDialog} onWithdraw={withdrawAIConsent} />{aiSuggestion && <Suggestion text={aiSuggestion} onAccept={acceptAISummary} onDismiss={() => setAiSuggestion("")} />}</>}
        {step === "Experience" && <>{renderList("Experience")}<div className="builder-ai-panel"><h3>Improve an experience description</h3><p>AI can rephrase the facts you provide. Review suggestions before accepting them.</p><textarea className="form-textarea" value={draft.experience?.[0]?.description || ""} onChange={(event) => draft.experience?.length ? updateItem("Experience", 0, "description", event.target.value) : null} placeholder="Add an experience entry and its description first." /><div className="builder-ai-actions"><button className="btn-outline" type="button" disabled={busy || !draft.experience?.length} onClick={() => askAI("improve-experience", "improve_experience", draft.experience?.[0]?.description || "")}>Improve description</button><button className="btn-outline" type="button" disabled={busy || !draft.experience?.length} onClick={() => askAI("improve-content", "suggest_achievement_bullets", draft.experience?.[0]?.description || "")}>Suggest achievement wording</button></div><AIConsentStatus state={aiConsentState} busy={consentBusy} onOpen={openAIConsentDialog} onWithdraw={withdrawAIConsent} />{aiSuggestion && <Suggestion text={aiSuggestion} onAccept={() => { if (draft.experience?.length) updateItem("Experience", 0, "description", aiSuggestion); setAiSuggestion(""); }} onDismiss={() => setAiSuggestion("")} />}</div></>}
        {step === "Education" && renderList("Education")}
        {step === "Skills" && <>{renderList("Skills")}<div className="builder-ai-panel"><h3>Skills suggested for your selected job</h3><select className="form-select" value={selectedJob} onChange={(event) => setSelectedJob(event.target.value)}><option value="">Select a job</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title} · {job.company}</option>)}</select><AIConsentStatus state={aiConsentState} busy={consentBusy} onOpen={openAIConsentDialog} onWithdraw={withdrawAIConsent} /><button className="btn-outline" type="button" disabled={busy || !selectedJob} onClick={() => askAI("suggest-skills", "suggest_relevant_skills")}>Suggest relevant skills</button>{aiSuggestion && <Suggestion text={aiSuggestion} onAccept={() => setAiSuggestion("")} onDismiss={() => setAiSuggestion("")} />}</div></>}
        {step === "Projects" && renderList("Projects")}{step === "Certifications" && renderList("Certifications")}{step === "Languages" && renderList("Languages")}{step === "Additional" && <>{renderList("Additional")}<div className="builder-extra-sections">Suggested sections: Awards, Publications, Volunteer Experience, Professional Memberships, Interests, References.</div></>}
        {step === "Template" && <><div className="builder-template-grid">{templates.map((template) => <button type="button" key={template.id} className={`builder-template-card${draft.template_id === template.id ? " selected" : ""}`} onClick={() => update({ template_id: template.id, appearance: { ...draft.appearance, accent: template.template_configuration?.accent || draft.appearance?.accent || "#2563eb", font_family: template.template_configuration?.font_family || draft.appearance?.font_family || "Arial" } })}><span className="template-preview-mark" style={{ "--template-accent": template.template_configuration?.accent || "#2563eb" }}>▤</span><strong>{template.template_name}</strong><small>{template.description}</small><small>{template.template_configuration?.layout === "two-column" ? "Two-column" : "Single column"}</small></button>)}</div><div className="builder-appearance-controls"><label>Accent color<input type="color" value={draft.appearance?.accent || "#2563eb"} onChange={(event) => update({ appearance: { ...draft.appearance, accent: event.target.value } })} /></label><label>Font<select className="form-select" value={draft.appearance?.font_family || "Arial"} onChange={(event) => update({ appearance: { ...draft.appearance, font_family: event.target.value } })}><option>Arial</option><option>Calibri</option><option>Georgia</option><option>Garamond</option><option>Helvetica</option></select></label><label>Font size<input type="range" min="9" max="12" value={draft.appearance?.font_size || 10} onChange={(event) => update({ appearance: { ...draft.appearance, font_size: Number(event.target.value) } })} /><span>{draft.appearance?.font_size || 10} pt</span></label></div><div className="builder-section-order"><h3>Section order</h3>{sectionNames.map((label, index) => <div key={`${label}-${index}`}><span>{index + 1}. {label}</span><button className="btn-secondary btn-compact" type="button" disabled={index === 0} onClick={() => moveSection(label, -1)}>↑</button><button className="btn-secondary btn-compact" type="button" disabled={index === sectionNames.length - 1} onClick={() => moveSection(label, 1)}>↓</button></div>)}</div></>}
        {step === "Preview" && <div className="builder-live-preview">{renderPreview()}</div>}
        {step === "Versions" && <div className="builder-versions"><div className="builder-version-actions"><button type="button" className="btn-outline" onClick={saveVersion}>Save current version</button><button type="button" className="btn-secondary" onClick={() => setStep(STEPS[0])}>Back to editor</button></div>{versions.length ? versions.map((version) => <article key={version.id}><div><strong>Version {version.version_number}</strong><p>{version.change_description} · {new Date(version.created_at).toLocaleString()}</p></div><button type="button" className="btn-outline btn-compact" onClick={() => restore(version)}>Restore</button></article>) : <p>No saved versions yet.</p>}</div>}
        <div className="builder-footer-actions"><button type="button" className="btn-secondary" onClick={saveVersion} disabled={busy || !draft.id}>Save version</button><div><button type="button" className="btn-secondary" onClick={() => setStep(STEPS[Math.max(0, STEPS.indexOf(step) - 1)])} disabled={step === STEPS[0] || step === "Versions"}>Previous</button><button type="button" className="btn-outline" onClick={() => step === "Preview" ? exportDocument("pdf") : setStep(STEPS[Math.min(STEPS.length - 1, STEPS.indexOf(step) + 1)])}>{step === "Preview" ? "Download PDF" : "Continue"}</button></div></div>
        {step !== "Preview" && <aside className="builder-preview-aside"><div className="builder-preview-aside-heading"><strong>Live preview</strong><button type="button" onClick={() => setStep("Preview")}>Open full preview</button></div>{renderPreview()}</aside>}
        {step === "Preview" && <div className="builder-export-actions"><button type="button" className="btn-primary" disabled={busy} onClick={persist}>Save resume</button><button type="button" className="btn-outline" disabled={busy} onClick={() => exportDocument("pdf")}>Download PDF</button><button type="button" className="btn-outline" disabled={busy} onClick={() => exportDocument("docx")}>Download DOCX</button><button type="button" className="btn-secondary" onClick={openVersions}>Version history</button></div>}
        {step === "Preview" && <div className="builder-optimization"><h3>Optimize for a recommended job</h3><p>Suggestions use the selected job description and your confirmed draft facts. Missing skills are not added to your list.</p><div className="builder-optimization-controls"><select className="form-select" value={selectedJob} onChange={(event) => setSelectedJob(event.target.value)}><option value="">Select a job recommendation</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title} · {job.company}{job.score == null ? "" : ` · ${Math.round(job.score)}% match`}</option>)}</select><button type="button" className="btn-outline" disabled={busy || !selectedJob} onClick={() => askAI("optimize-for-job", "optimize_for_job", JSON.stringify(draft))}>Generate optimization suggestions</button></div>{selectedJobRecord && <div className="builder-match-breakdown"><div><strong>Matching skills</strong><span>{matchedJobSkills.length ? matchedJobSkills.join(", ") : "No matching skills confirmed yet"}</span></div><div><strong>Job skills not listed in this resume</strong><span>{missingJobSkills.length ? missingJobSkills.join(", ") : "No additional required skills listed"}</span></div><small>Only add a skill after confirming that it reflects your experience.</small></div>}<AIConsentStatus state={aiConsentState} busy={consentBusy} onOpen={openAIConsentDialog} onWithdraw={withdrawAIConsent} />{aiSuggestion && <Suggestion text={aiSuggestion} onAccept={() => { update({ professional_summary: aiSuggestion }); setAiSuggestion(""); }} onDismiss={() => setAiSuggestion("")} />}</div>}
      </div>
    </div>
    {showAIConsentDialog && <div className="modal-backdrop ai-consent-backdrop" role="presentation"><section className="modal-content ai-consent-dialog" role="dialog" aria-modal="true" aria-labelledby="ai-consent-title" aria-describedby="ai-consent-description"><span className="dashboard-eyebrow">PRIVACY CHOICE · POLICY {aiConsentState?.policy_version || "CURRENT"}</span><h2 id="ai-consent-title">Consent to external AI processing</h2><p id="ai-consent-description">To generate this writing suggestion, relevant resume details, the text you ask us to improve, and the selected job description may be sent to the AI provider configured by this service. Common contact fields are removed from the request, but resume text you write may still contain identifying information. Review the provider and data handling details in the <a href="/privacy-policy.html" target="_blank" rel="noreferrer">Privacy Policy</a>.</p><p>Consent is optional. If you continue, we save your choice with the policy version and timestamp for up to one year. You can withdraw it later. No resume content is sent until you select the checkbox and continue.</p><label className="ai-consent-explicit"><input type="checkbox" checked={aiConsentChecked} onChange={(event) => setAIConsentChecked(event.target.checked)} /><span>I understand and consent to external AI processing.</span></label>{aiConsentState?.status === "expired" && <div className="dashboard-error" role="status">Your previous consent expired or the privacy policy changed. Review the current notice and consent again to continue.</div>}{error && <div className="dashboard-error" role="alert">{error}</div>}<div className="ai-consent-actions"><button type="button" className="btn-secondary" disabled={consentBusy} onClick={declineAIConsent}>Cancel</button><button type="button" className="btn-primary" disabled={!aiConsentChecked || consentBusy} onClick={continueWithAIConsent}>{consentBusy ? "Saving…" : "Continue"}</button></div></section></div>}
  </section>;
}

function Field({ field, value, onChange }) {
  if (field === "currently_working") return <span className="builder-checkbox"><input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} /> Yes</span>;
  if (["description", "achievements", "content", "technologies"].includes(field)) return <textarea className="form-textarea" value={value} onChange={(event) => onChange(event.target.value)} rows={field === "description" || field === "content" ? 3 : 2} />;
  const type = ["start_date", "end_date", "issue_date", "expiration_date"].includes(field) ? "month" : ["start_year", "graduation_year"].includes(field) ? "number" : field.includes("url") || ["linkedin", "github", "portfolio", "website"].includes(field) ? "url" : "text";
  return <input className="form-input" type={type} value={value} onChange={(event) => onChange(event.target.value)} />;
}

function AIConsentStatus({ state, busy, onOpen, onWithdraw }) {
  if (!state) return <p className="builder-ai-consent-status">Checking the saved AI privacy choice…</p>;
  if (state.processing_mode === "local") return <div className="builder-ai-consent-status local"><span>Local AI mode is active. External processing consent is not required.</span></div>;
  if (state.status === "unavailable") return <div className="builder-ai-consent-status error" role="status">{state.error || "The saved AI consent status is unavailable."}</div>;
  if (state.consented) return <div className="builder-ai-consent-status"><span>External AI consent is saved until {state.expires_at ? new Date(state.expires_at).toLocaleDateString() : "further notice"}.</span><button type="button" disabled={busy} onClick={onWithdraw}>Withdraw consent</button></div>;
  const reason = state.status === "revoked" ? "External AI consent was withdrawn." : state.status === "expired" ? "External AI consent expired or the policy changed." : "External AI consent has not been given.";
  return <div className="builder-ai-consent-status"><span>{reason} AI requests stay blocked until you consent.</span><button type="button" disabled={busy || !state.provider_available} onClick={onOpen}>Review consent</button></div>;
}
function Suggestion({ text, onAccept, onDismiss }) { return <div className="builder-ai-suggestion"><strong>AI suggestion — review before using</strong><p>{text}</p><div><button type="button" className="btn-primary btn-compact" onClick={onAccept}>Accept suggestion</button><button type="button" className="btn-secondary btn-compact" onClick={onDismiss}>Keep original</button></div></div>; }
