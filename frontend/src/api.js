// Centralized API client for HAJOBEMA Resume Analyzer & Job Recommender

// In development, send API calls through Vite's proxy to avoid browser CORS and
// localhost/127.0.0.1 origin mismatches. Set VITE_API_URL for a separate API host.
const BASE = import.meta.env.VITE_API_URL ?? "";

export const getToken = () => localStorage.getItem("token") || sessionStorage.getItem("token");
export const setToken = (t, remember = true) => {
  localStorage.removeItem("token");
  sessionStorage.removeItem("token");
  localStorage.removeItem("user_cache");
  sessionStorage.removeItem("user_cache");
  if (t) {
    (remember ? localStorage : sessionStorage).setItem("token", t);
  }
};

export const getCachedUser = () => {
  try {
    const raw = localStorage.getItem("user_cache") || sessionStorage.getItem("user_cache");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setCachedUser = (u) => {
  if (u) {
    const storage = sessionStorage.getItem("token") ? sessionStorage : localStorage;
    storage.setItem("user_cache", JSON.stringify(u));
  } else {
    localStorage.removeItem("user_cache");
    sessionStorage.removeItem("user_cache");
  }
};

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(`${BASE}${path}`, { ...options, headers });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("Could not connect to the API. Make sure the backend is running and try again.");
    }
    throw error;
  }
  if (!res.ok) {
    let errDetail = `Request failed with status ${res.status}`;
    let errCode = null;
    let errProviderStatus = null;
    try {
      const errJson = await res.json();
      if (errJson && errJson.detail) {
        if (typeof errJson.detail === "string") {
          errDetail = errJson.detail;
        } else if (Array.isArray(errJson.detail)) {
          errDetail = errJson.detail.map((d) => d.msg || JSON.stringify(d)).join(", ");
        } else if (typeof errJson.detail === "object") {
          errDetail = errJson.detail.message || errJson.detail.error || JSON.stringify(errJson.detail);
          errCode = errJson.detail.code || null;
          errProviderStatus = errJson.detail.status || null;
        }
      }
    } catch {
      // Non-JSON error body
    }
    const error = new Error(errDetail);
    if (errCode) error.code = errCode;
    if (errProviderStatus) error.providerStatus = errProviderStatus;
    throw error;
  }

  if (res.status === 204) return null;
  return res.json();
}

// Authentication
export async function register(body) {
  return request("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function login(email, password, remember = true) {
  const form = new URLSearchParams({ username: email, password });
  const data = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  setToken(data.access_token, remember);
  if (data.user) {
    setCachedUser(data.user);
  }
  return data;
}

export async function getMe() {
  const user = await request("/api/auth/me");
  setCachedUser(user);
  return user;
}

export async function requestPasswordReset(email) {
  return request("/api/auth/password-reset/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
}

export async function confirmPasswordReset(token, newPassword) {
  return request("/api/auth/password-reset/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, new_password: newPassword }) });
}

export async function getPublicStats() {
  return request("/api/public/stats");
}

// Resume Operations
export async function uploadResume(file, consentGiven = false) {
  const form = new FormData();
  form.append("file", file);
  form.append("consent_given", String(consentGiven));
  return request("/api/resumes/upload", {
    method: "POST",
    body: form,
  });
}

export async function listResumes() {
  return request("/api/resumes");
}

export async function getResume(resumeId) {
  return request(`/api/resumes/${resumeId}`);
}

export async function downloadResumeReport(resumeId) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${BASE}/api/resumes/${resumeId}/report.pdf`, { headers });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("Could not connect to the API. Make sure the backend is running and try again.");
    }
    throw error;
  }

  if (!res.ok) {
    let message = `Could not generate report (status ${res.status}).`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      // Keep the useful status message for non-JSON responses.
    }
    throw new Error(message);
  }
  if (!res.headers.get("content-type")?.toLowerCase().includes("application/pdf")) {
    throw new Error("The server returned an invalid report format. Please try again.");
  }

  const blob = await res.blob();
  if (blob.size < 5) throw new Error("The generated PDF was empty. Please try again.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "Resume_Analysis_Report.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function updateResumeProfile(resumeId, profile) {
  return request(`/api/resumes/${resumeId}/profile`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
}

export async function deleteResume(resumeId) {
  return request(`/api/resumes/${resumeId}`, {
    method: "DELETE",
  });
}

// Job Recommendations & Search
export async function getRecommendations(resumeId, topN = 10) {
  return request(`/api/jobs/recommendations/${resumeId}?top_n=${topN}`);
}

export async function submitRecommendationFeedback(resumeId, jobId, relevant) {
  return request("/api/jobs/feedback/recommendation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resume_id: resumeId, job_id: jobId, relevant }),
  });
}

export async function getSkillTrends(limit = 12) {
  return request(`/api/jobs/skill-trends?limit=${limit}`);
}

export async function listJobs(q = "", skip = 0, limit = 50) {
  const params = new URLSearchParams();
  if (q) params.append("q", q);
  if (skip) params.append("skip", skip);
  if (limit) params.append("limit", limit);
  const qs = params.toString();
  return request(`/api/jobs${qs ? `?${qs}` : ""}`);
}

export async function getJobDetail(jobId) {
  return request(`/api/jobs/${jobId}`);
}

// Saved Jobs
export async function saveJob(jobId) {
  return request(`/api/jobs/${jobId}/save`, {
    method: "POST",
  });
}

export async function unsaveJob(jobId) {
  return request(`/api/jobs/${jobId}/save`, {
    method: "DELETE",
  });
}

export async function listSavedJobs() {
  return request("/api/jobs/saved/me");
}

export async function trackJobView(jobId) {
  return request(`/api/jobs/${jobId}/view`, { method: "POST" });
}

// Administrator and candidate dashboards
export async function getAdminOverview(activeDays = 30) {
  return request(`/api/admin/overview?active_days=${activeDays}`);
}

export async function getAdminAnalytics(period = "weekly") {
  return request(`/api/admin/analytics?period=${period}`);
}

export async function listAdminNewUsers({ query = "", dateFrom = "", dateTo = "", skip = 0, limit = 10 } = {}) {
  const params = new URLSearchParams({ skip: String(skip), limit: String(limit) });
  if (query) params.set("query", query);
  if (dateFrom) params.set("date_from", dateFrom);
  if (dateTo) params.set("date_to", dateTo);
  return request(`/api/admin/users/new?${params}`);
}

export async function listAdminActiveUsers({ query = "", activeDays = 30, skip = 0, limit = 10 } = {}) {
  const params = new URLSearchParams({ active_days: String(activeDays), skip: String(skip), limit: String(limit) });
  if (query) params.set("query", query);
  return request(`/api/admin/users/active?${params}`);
}

export async function listAdminTopPerformers({ query = "", skill = "", profileStatus = "", limit = 10 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (query) params.set("query", query);
  if (skill) params.set("skill", skill);
  if (profileStatus) params.set("profile_status", profileStatus);
  return request(`/api/admin/top-performers?${params}`);
}

export async function getAdminCandidate(candidateId) {
  return request(`/api/admin/candidates/${candidateId}`);
}

export async function getCandidateDashboard() {
  return request("/api/candidate/dashboard");
}

export async function getCandidatePerformance() {
  return request("/api/candidate/performance");
}

export async function getCandidateActivity(skip = 0, limit = 20) {
  return request(`/api/candidate/activity?skip=${skip}&limit=${limit}`);
}

// AI Resume Builder
export const listBuilderResumes = () => request("/api/resume-builder/resumes");
export const getBuilderResume = (id) => request(`/api/resume-builder/resumes/${id}`);
export const createBuilderResume = (body) => request("/api/resume-builder/resumes", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
export const updateBuilderResume = (id, body) => request(`/api/resume-builder/resumes/${id}`, {
  method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
export const deleteBuilderResume = (id) => request(`/api/resume-builder/resumes/${id}`, { method: "DELETE" });
export const duplicateBuilderResume = (id) => request(`/api/resume-builder/resumes/${id}/duplicate`, { method: "POST" });
export const importBuilderResume = (id) => request(`/api/resume-builder/resumes/import/${id}`, { method: "POST" });
export const listBuilderVersions = (id) => request(`/api/resume-builder/resumes/${id}/versions`);
export const saveBuilderVersion = (id, changeDescription) => request(`/api/resume-builder/resumes/${id}/versions`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ change_description: changeDescription }),
});
export const restoreBuilderVersion = (id, versionId) => request(`/api/resume-builder/resumes/${id}/restore/${versionId}`, { method: "POST" });
export const listBuilderTemplates = () => request("/api/resume-builder/templates");
export const listBuilderAdminTemplates = () => request("/api/admin/resume-builder/templates");
export const saveBuilderAdminTemplate = (body, id) => request(`/api/admin/resume-builder/templates${id ? `/${id}` : ""}`, {
  method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
export const deactivateBuilderAdminTemplate = (id) => request(`/api/admin/resume-builder/templates/${id}`, { method: "DELETE" });
export const getBuilderAdminAnalytics = () => request("/api/admin/resume-builder/analytics");
export const getBuilderAIUsage = (skip = 0, limit = 50) => request(`/api/admin/resume-builder/usage?skip=${skip}&limit=${limit}`);
export const getBuilderAdminSettings = () => request("/api/admin/resume-builder/settings");
export const updateBuilderAdminSettings = (body) => request("/api/admin/resume-builder/settings", {
  method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
export const testBuilderAIProviderConnection = (body) => request("/api/admin/resume-builder/settings/test-connection", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

export async function requestResumeAI(path, payload) {
  return request(`/api/resume-builder/ai/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
}

export const getBuilderAIConsent = () => request("/api/resume-builder/ai/consent");
export const updateBuilderAIConsent = (consented, policyVersion) => request("/api/resume-builder/ai/consent", {
  method: "PUT", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ consented, policy_version: policyVersion }),
});

export async function downloadBuilderExport(resumeId, format) {
  const path = `/api/resume-builder/resumes/${resumeId}/export/${format}`;
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${BASE}${path}`, { headers });
  if (!response.ok) {
    let message = `Export failed with status ${response.status}`;
    try { message = (await response.json()).detail || message; } catch { /* keep status message */ }
    throw new Error(message);
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error("The generated file was empty.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Resume.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Admin Operations
export async function createJob(jobData) {
  return request("/api/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(jobData),
  });
}

export async function updateJob(jobId, jobData) {
  return request(`/api/jobs/${jobId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(jobData),
  });
}

export async function deleteJob(jobId) {
  return request(`/api/jobs/${jobId}`, {
    method: "DELETE",
  });
}

export async function checkHealth() {
  return request("/api/health");
}
