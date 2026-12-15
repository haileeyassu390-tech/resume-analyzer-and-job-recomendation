import React, { useEffect, useState } from "react";
import { deactivateBuilderAdminTemplate, getBuilderAdminAnalytics, getBuilderAdminSettings, getBuilderAIUsage, listBuilderAdminTemplates, saveBuilderAdminTemplate, testBuilderAIProviderConnection, updateBuilderAdminSettings } from "../api";
import DashboardStatCard from "./dashboard/DashboardStatCard";

const EMPTY = { template_name: "", description: "", category: "professional", template_configuration: { layout: "single", accent: "#2563eb" }, is_active: true, is_default: false };
const PROVIDER_DEFAULT_MODELS = { openai: "gpt-4o-mini", gemini: "gemini-flash-latest", ollama: "llama3.2" };

export default function ResumeBuilderAdmin() {
  const [analytics, setAnalytics] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [usage, setUsage] = useState([]);
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingProvider, setTestingProvider] = useState(false);

  async function load() {
    setLoading(true); setError("");
    try {
      const [summary, rows, requests, config] = await Promise.all([getBuilderAdminAnalytics(), listBuilderAdminTemplates(), getBuilderAIUsage(), getBuilderAdminSettings()]);
      setAnalytics(summary); setTemplates(rows); setUsage(requests); setSettings(config);
    } catch (err) { setError(err.message || "Could not load resume builder administration."); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function save(event) {
    event.preventDefault(); setError(""); setMessage("");
    try {
      await saveBuilderAdminTemplate(form, editingId);
      setForm(null); setEditingId(null); setMessage("Template saved."); await load();
    } catch (err) { setError(err.message || "Could not save this template."); }
  }
  async function deactivate(template) {
    if (!window.confirm(`Deactivate the “${template.template_name}” template?`)) return;
    try { await deactivateBuilderAdminTemplate(template.id); setMessage("Template deactivated."); await load(); }
    catch (err) { setError(err.message); }
  }
  function edit(template) {
    setEditingId(template.id);
    setForm({ template_name: template.template_name, description: template.description, category: template.category,
      template_configuration: template.template_configuration || { layout: "single", accent: "#2563eb" },
      is_active: template.is_active, is_default: template.is_default });
  }

  async function saveSettings(event) {
    event.preventDefault(); setError(""); setMessage(""); setSavingSettings(true);
    try { setSettings(await updateBuilderAdminSettings(settings)); setMessage("Builder settings saved."); }
    catch (err) { setError(err.message || "Could not save builder settings."); }
    finally { setSavingSettings(false); }
  }

  async function testProviderConnection() {
    if (!settings) return;
    setError(""); setMessage(""); setTestingProvider(true);
    try {
      const result = await testBuilderAIProviderConnection({ provider: settings.ai_provider, model: settings.ai_model });
      setSettings({ ...settings, connection_verified: true, provider_status: "connected" });
      setMessage(result.message || `Connected to ${result.provider} successfully.`);
    } catch (err) {
      setSettings({ ...settings, ai_enabled: false, connection_verified: false, provider_status: err.providerStatus || "Provider unavailable" });
      setError(err.message || "Provider connection test failed.");
    } finally { setTestingProvider(false); }
  }

  function changeProvider(provider) {
    setSettings({ ...settings, ai_provider: provider, ai_model: PROVIDER_DEFAULT_MODELS[provider], ai_enabled: false,
      connection_verified: false, provider_status: "not_tested" });
  }

  function changeModel(ai_model) {
    setSettings({ ...settings, ai_model, ai_enabled: false, connection_verified: false, provider_status: "not_tested" });
  }

  return <section className="dashboard-page builder-admin-page">
    <header className="dashboard-page-heading"><div><span className="dashboard-eyebrow">PLATFORM MANAGEMENT</span><h1>Resume Builder Overview</h1><p>Template availability and usage totals. Candidate resume content is excluded from these analytics.</p></div><button type="button" className="btn-primary" onClick={() => { setEditingId(null); setForm({ ...EMPTY, template_configuration: { ...EMPTY.template_configuration } }); }}>＋ New template</button></header>
    {error && <div role="alert" className="dashboard-error">{error}</div>}{message && <div role="status" className="builder-notice">{message}</div>}
    {loading && !analytics ? <div className="dashboard-panel dashboard-loading">Loading builder analytics…</div> : analytics && <div className="dashboard-stat-grid builder-admin-stat-grid">
      <DashboardStatCard label="Resumes created" value={analytics.total_resumes} hint="Saved builder documents" icon="resume" />
      <DashboardStatCard label="Active builders" value={analytics.active_builders} hint="Candidates with saved resumes" icon="candidate" />
      <DashboardStatCard label="Downloads" value={analytics.total_downloads} hint={`${analytics.pdf_exports} PDF · ${analytics.docx_exports} DOCX`} icon="resume" />
      <DashboardStatCard label="AI requests" value={analytics.ai_requests} hint={`${analytics.ai_successes} successful · ${analytics.ai_failures} failed`} icon="active" />
    </div>}
    {form && <form className="dashboard-panel builder-template-form" onSubmit={save}><div className="dashboard-panel-heading"><div><h2>{editingId ? "Edit template" : "Create template"}</h2><p>Template settings apply to future preview and export selections.</p></div><button className="btn-secondary" type="button" onClick={() => setForm(null)}>Close</button></div>
      <div className="builder-form-grid"><label>Template name<input required className="form-input" maxLength="80" value={form.template_name} onChange={(event) => setForm({ ...form, template_name: event.target.value })} /></label><label>Category<input className="form-input" value={form.category} maxLength="40" onChange={(event) => setForm({ ...form, category: event.target.value })} /></label><label className="span-two">Description<textarea className="form-textarea" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label><label>Layout<select className="form-select" value={form.template_configuration.layout || "single"} onChange={(event) => setForm({ ...form, template_configuration: { ...form.template_configuration, layout: event.target.value } })}><option value="single">Single column</option><option value="two-column">Two column</option></select></label><label>Accent color<input type="color" value={form.template_configuration.accent || "#2563eb"} onChange={(event) => setForm({ ...form, template_configuration: { ...form.template_configuration, accent: event.target.value } })} /></label></div>
      <div className="builder-admin-form-flags"><label><input type="checkbox" checked={form.is_active} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} /> Active</label><label><input type="checkbox" checked={form.is_default} onChange={(event) => setForm({ ...form, is_default: event.target.checked })} /> Default template</label></div><div className="builder-form-actions"><button className="btn-primary" type="submit">Save template</button></div>
    </form>}
    {settings && <form className="dashboard-panel builder-template-form" onSubmit={saveSettings}>
      <div className="dashboard-panel-heading"><div><h2>System configuration</h2><p>Provider selection and enablement are stored in the database. API keys stay in backend environment variables and are never sent to the browser.</p></div></div>
      <div className="builder-admin-settings-grid">
        <label>AI provider<select className="form-select" value={settings.ai_provider} onChange={(event) => changeProvider(event.target.value)}><option value="openai">OpenAI</option><option value="gemini">Google Gemini</option><option value="ollama">Ollama (local)</option></select></label>
        <label>Provider model<input className="form-input" required maxLength="120" value={settings.ai_model} onChange={(event) => changeModel(event.target.value)} /></label>
        <div className="builder-ai-provider-status" role="status"><strong>Connection status: {settings.connection_verified ? "Connected" : settings.provider_status || "Provider unavailable"}</strong><span>AI writing: {settings.ai_enabled ? "Enabled" : "AI writing disabled"}</span><small>{settings.ai_provider === "openai" ? "Configure OPENAI_API_KEY on the backend." : settings.ai_provider === "gemini" ? "Configure GEMINI_API_KEY or GOOGLE_API_KEY on the backend." : "Configure Ollama locally and set OLLAMA_BASE_URL if it is not on the default endpoint."} Secret values are never displayed.</small></div>
        <div className="builder-ai-provider-actions"><button type="button" className="btn-outline" disabled={testingProvider || savingSettings || !settings.ai_model.trim()} onClick={testProviderConnection}>{testingProvider ? "Testing provider…" : "Test Connection"}</button><label><input type="checkbox" checked={settings.ai_enabled} disabled={!settings.connection_verified && !settings.ai_enabled} onChange={(event) => setSettings({ ...settings, ai_enabled: event.target.checked })} /> Enable AI writing</label></div>
        <label>Maximum saved resumes per candidate<input className="form-input" type="number" min="1" max="100" value={settings.max_saved_resumes} onChange={(event) => setSettings({ ...settings, max_saved_resumes: Number(event.target.value) })} /></label>
        <label>Maximum document size (characters)<input className="form-input" type="number" min="1000" max="500000" value={settings.max_document_chars} onChange={(event) => setSettings({ ...settings, max_document_chars: Number(event.target.value) })} /></label>
        <label><input type="checkbox" checked={settings.exports_pdf} onChange={(event) => setSettings({ ...settings, exports_pdf: event.target.checked })} /> Allow PDF export</label>
        <label><input type="checkbox" checked={settings.exports_docx} onChange={(event) => setSettings({ ...settings, exports_docx: event.target.checked })} /> Allow DOCX export</label>
      </div>
      <div className="builder-form-actions"><button className="btn-primary" type="submit" disabled={savingSettings || testingProvider}>{savingSettings ? "Saving settings…" : "Save settings"}</button></div>
    </form>}
    <section className="dashboard-panel dashboard-table-panel"><div className="dashboard-panel-heading"><div><h2>Template management</h2><p>Choose availability and default template. Deactivated templates remain attached to saved resumes.</p></div></div><div className="dashboard-table-scroll"><table className="dashboard-table"><thead><tr><th>Template</th><th>Category</th><th>Layout</th><th>Usage</th><th>Status</th><th>Actions</th></tr></thead><tbody>{templates.map((template) => <tr key={template.id}><td><strong>{template.template_name}</strong><small>{template.description}</small></td><td>{template.category}</td><td>{template.template_configuration?.layout || "single"}</td><td>{analytics?.templates?.find((item) => item.name === template.template_name)?.uses || 0}</td><td><span className={`dashboard-status${template.is_active ? " status-active" : ""}`}>{template.is_default ? "Default" : template.is_active ? "Active" : "Inactive"}</span></td><td><div className="builder-table-actions"><button className="btn-outline btn-compact" type="button" onClick={() => edit(template)}>Edit</button>{template.is_active && <button className="btn-secondary btn-compact" type="button" onClick={() => deactivate(template)}>Deactivate</button>}</div></td></tr>)}</tbody></table></div></section>
    <section className="dashboard-panel dashboard-table-panel"><div className="dashboard-panel-heading"><div><h2>AI usage</h2><p>Operational metadata only; private candidate text is never shown here.</p></div></div><div className="dashboard-table-scroll"><table className="dashboard-table"><thead><tr><th>Request</th><th>Provider / model</th><th>Status</th><th>Duration</th><th>Created</th></tr></thead><tbody>{usage.map((row) => <tr key={row.id}><td>{row.request_type}</td><td>{row.provider} / {row.model}</td><td>{row.status}</td><td>{row.processing_time == null ? "—" : `${row.processing_time}s`}</td><td>{new Date(row.created_at).toLocaleString()}</td></tr>)}</tbody></table>{!usage.length && <p className="dashboard-empty">No AI requests have been recorded.</p>}</div></section>
  </section>;
}
