# TalentPulse | Resume Analyzer & Job Recommendation System

An intelligent, full-stack web application for automated resume parsing, ATS (Applicant Tracking System) scoring, skill taxonomy extraction, and personalized job matching using Natural Language Processing and Hybrid Content-Based Filtering.

Developed as a Final Year Project Documentation and Implementation for the Department of Software Engineering, College of Computing and Informatics, Mekdela Amba University.

---

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [Technology Stack](#technology-stack)
- [Requirements Checklist & Verification](#requirements-checklist--verification)
- [AI Resume Builder](#ai-resume-builder)
- [Prerequisites](#prerequisites)
- [Installation & Local Setup](#installation--local-setup)
  - [Backend Setup](#1-backend-setup)
  - [Frontend Setup](#2-frontend-setup)
- [Docker Deployment](#docker-deployment)
- [Seed Data & Demo Accounts](#seed-data--demo-accounts)
- [Running Automated Tests](#running-automated-tests)
- [REST API Reference](#rest-api-reference)
- [ATS Scoring & Algorithm Design](#ats-scoring--algorithm-design)
- [Model Evaluation, Vocabulary & Data Policy](#model-evaluation-vocabulary--data-policy)
- [Troubleshooting & FAQs](#troubleshooting--faqs)

---

## Overview

Job seekers frequently face high rejection rates due to unstructured resumes or missing target keywords, without receiving actionable feedback. Recruiters receive hundreds of resumes for a single opening and depend on automated ATS filters that discard qualified candidates.

**TalentPulse** bridges this gap:
1. **Automated Document Ingestion**: Upload resumes as **PDF**, **DOCX**, or plain-text **TXT** files (up to 5 MB).
2. **Structured Resume Profile**: Extracts skills, education, and experience, along with contact details and standard resume sections.
3. **Curated Skills Taxonomy**: Detects 79 canonical skills (123 searchable terms with aliases) across 7 software engineering disciplines using regex with custom non-word boundaries.
4. **Transparent ATS Scoring**: Produces an explainable score between 0 and 100 based on 6 weighted components, paired with concrete improvement recommendations.
5. **Explained Job Matching**: Compares the resume profile with job descriptions and ranks vacancies using a composite multi-signal formula. Recommendations show matching skills and missing skills, while the analysis report suggests ways to improve the resume:
   $$\text{Score}(r, j) = 0.55 \times \text{SkillMatch} + 0.30 \times \text{TextSim} + 0.15 \times \text{ExpFit}$$
   Revealing both matched skills and the missing skill gap for career growth.

---

## Key Features

- **Document Parsing**: Robust PDF extraction with `pdfplumber`, DOCX extraction across paragraphs and layout tables with `python-docx`, and resilient multi-encoding text decoding.
- **Flexible Resume Review**: Upload by drag-and-drop, paste resume text, review and edit the parsed skills, education, and experience, then download a formatted PDF analysis report with personalized job matches.
- **Explained Job Fit**: View ranked job match scores with score bars and a skills gap showing matching, missing, and additional profile skills.
- **Role-Specific Resume Tips**: See actionable suggestions for each vacancy based on missing skills, experience fit, and text similarity.
- **Job Description Parsing**: Extract known taxonomy skills and explicit experience requirements from job text when creating or editing vacancies.
- **Feedback-Tuned Ranking**: Mark job matches relevant or not relevant. After four labeled jobs with both choices, a personalized logistic ranker learns from the candidate's feedback.
- **Job Skill Trends**: Review an at-a-glance chart of skill frequency across the available job catalog.
- **English and Amharic Section Headings**: Detect the standard resume sections when headings are written in English or supported Amharic terms. Skill, degree, and ATS phrase extraction remains primarily English-based.
- **Bilingual Interface**: Use the English/አማርኛ button in the header to switch the main interface language. The selection is saved in this browser.
- **Consent & Responsive Layout**: Resume analysis requires accepting the data notice, and the analysis and recommendation views adapt to mobile screens.
- **Skill Taxonomy Engine**: 79 canonical skills categorized into *Programming Languages*, *Web & Mobile*, *Databases*, *Data & AI*, *DevOps & Cloud*, *Engineering Practices*, and *Soft Skills*. Longest-phrase greedy matching prevents substrings collisions (e.g., "react native" before "react", "c++", "c#", "node.js").
- **ATS Readiness Audit**: Interactive radial score gauge color-coded into Good (75-100), Fair (50-74), and Poor (<50), with 6 factor bars: Contact (15 pts), Sections (25 pts), Skill Richness (25 pts), Length (10 pts), Quantified Metrics (15 pts), and Action Verbs (10 pts).
- **Candidate Portfolio**: Candidates can list, view, and delete their previously analyzed resumes with strict user-ownership enforcement.
- **AI Resume Builder**: Candidates can create and import structured resumes, manage versions, select from eight templates, preview edits live, and export PDF or DOCX. AI writing is optional and requires both server-side provider configuration and per-request candidate consent.
- **Resume Builder Administration**: Admins can manage template availability and configuration, view privacy-safe usage analytics, and control export and saved-document limits.
- **Explainable Job Recommendations**: Top-N recommendations displaying individual fit sub-scores, green matched skill chips, and orange learning-gap badges.
- **Search & Save Positions**: Search jobs by title, company, or location. Bookmark jobs to a personal saved list.
- **Admin Management Portal**: Administrative interface to create, validate, and delete jobs. Automated canonical normalization of skills upon creation.
- **Security by Default**: Salted `PBKDF2-HMAC-SHA256` hashing (200,000 iterations), constant-time digest comparison, 60-minute JWT bearer tokens, and SQLAlchemy parameterized queries.

### AI Resume Builder provider configuration

The AI writing provider is external by default (`RESUME_AI_PROCESSING_MODE=external`) and requires each candidate's current, explicitly saved consent before any writing request is sent. Consent records expire after one year and can be withdrawn from the Resume Builder. Set `RESUME_AI_PROCESSING_MODE=local` only when `RESUME_AI_BASE_URL` points to a local or private AI service that processes requests locally; in this mode the external-consent prompt is skipped and the provider authorization header is omitted. Review [the AI processing privacy notice](frontend/public/privacy-policy.html) and [data retention and consent notes](docs/data-retention-and-consent.md) for deployment considerations.

---

## System Architecture

The application adopts a clean, layered 3-tier architecture:

```
[ Frontend: React + Vite SPA (Vanilla CSS Design System) ]
                          │
                   REST APIs (JWT)
                          ▼
[ Application Layer: FastAPI (Python 3.11+) ]
   ├── Routers: auth, resumes, jobs
   ├── Services:
   │     ├── parser.py      (PDF, DOCX, TXT clean text extraction)
   │     ├── skills.py      (79 skills taxonomy & regex alias matcher)
   │     ├── analyzer.py    (Contact, sections, exp & 6-factor ATS)
   │     └── recommender.py (TF-IDF vectorizer, cosine sim, hybrid score)
   └── Security: PBKDF2 hashing, JWT verification, role guards
                          │
                  SQLAlchemy 2.0 ORM
                          ▼
[ Relational Data Tier: SQLite (Dev/Test) or PostgreSQL 16 (Prod) ]
```

---

## Technology Stack

- **Backend**: FastAPI 0.115+, Uvicorn 0.30+, SQLAlchemy 2.0+, Pydantic v2, PyJWT, scikit-learn 1.5+, pdfplumber 0.11+, python-docx 1.1+, pytest 8.3+, httpx 0.27+.
- **Frontend**: React 18, Vite 5, Vanilla CSS Design System with dark glassmorphism and modern typography (Outfit & Plus Jakarta Sans).
- **Database**: SQLite (default zero-configuration) or PostgreSQL 16.
- **Containerization**: Dockerfile & Docker Compose v2.

---

## Requirements Checklist & Verification

| Requirement ID | Specification Requirement | Implementation Location | Status |
| :--- | :--- | :--- | :--- |
| **FR-01** | User registration (min 8 char password, email unique) | `backend/app/routers/auth.py` | **COMPLETE** |
| **FR-02** | Email/password login with time-limited JWT | `backend/app/security.py`, `backend/app/routers/auth.py` | **COMPLETE** |
| **FR-03** | Resume upload (PDF, DOCX, TXT, max 5MB) | `backend/app/routers/resumes.py`, `UploadResume.jsx` | **COMPLETE** |
| **FR-04** | Text extraction and rejection of unreadable files (415, 422, 413) | `backend/app/services/parser.py`, `resumes.py` | **COMPLETE** |
| **FR-05** | Detection of email, phone, and LinkedIn/GitHub links | `backend/app/services/analyzer.py` | **COMPLETE** |
| **FR-06** | Standard section detection (summary, experience, education, etc.) | `backend/app/services/analyzer.py` | **COMPLETE** |
| **FR-07** | Categorized skill extraction using 79 canonical skills & 123 aliases | `backend/app/services/skills.py` | **COMPLETE** |
| **FR-08** | Education qualification extraction & experience estimation | `backend/app/services/analyzer.py` | **COMPLETE** |
| **FR-09** | 0-100 ATS score calculation & actionable suggestions | `backend/app/services/analyzer.py`, `AnalysisReport.jsx`| **COMPLETE** |
| **FR-10** | Store resume & analysis; list, view, and delete own resumes | `backend/app/routers/resumes.py`, `ResumeHistory.jsx` | **COMPLETE** |
| **FR-11** | Hybrid recommendation ranking (skills 55%, text 30%, exp 15%) | `backend/app/services/recommender.py` | **COMPLETE** |
| **FR-12** | Display match score, matched skills, and learning gap skills | `Recommendations.jsx`, `backend/app/routers/jobs.py` | **COMPLETE** |
| **FR-13** | Administrator job creation, normalization, and deletion | `backend/app/routers/jobs.py`, `AdminJobs.jsx` | **COMPLETE** |
| **FR-14** | Search jobs by title, company, or location | `backend/app/routers/jobs.py`, `JobSearch.jsx` | **COMPLETE** |
| **FR-15** | Save and view bookmarked jobs | `backend/app/routers/jobs.py`, `SavedJobs.jsx` | **COMPLETE** |
| **FR-16** | Strict resume owner access & role authorization checks | `backend/app/security.py`, `resumes.py` | **COMPLETE** |

---

## Prerequisites

- **Python**: Version 3.11 or newer (Python 3.12 / 3.14 tested).
- **Node.js**: Version 18 or newer (v20+ recommended).
- **Git** (optional).
- **Docker Desktop** (optional, for containerized run).

---

## Installation & Local Setup

### 1. Backend Setup

```bash
# Navigate to the backend directory
cd backend

# Create and activate a virtual environment
python -m venv venv
# On Windows:
venv\Scripts\activate
# On Linux/macOS:
# source venv/bin/activate

# Install required packages
pip install -r requirements.txt

# Seed administrator user and sample vacancies
python seed_jobs.py

# Start the FastAPI backend server
uvicorn app.main:app --reload --port 8000
```

The interactive API documentation is accessible at: **`http://localhost:8000/docs`**.

New resume builder ORM tables are added to the existing database at application startup. For a database that already has the core application tables and uses Alembic deployments, apply the included module migration from `backend` with `alembic upgrade head`.

### 2. Frontend Setup

In a separate terminal window:

```bash
# Navigate to the frontend directory
cd frontend

# Install npm dependencies
cd frontend

# Start the Vite development server
npm run dev
```

Open your browser at: **`http://localhost:5173`**.

### AI Resume Builder

Candidates can open **AI Resume Builder** from the top navigation or Candidate Dashboard. Create a draft, import an analyzed resume, complete or reorder sections, pick a template, inspect the live preview, and save or download PDF/DOCX files. Saved versions can be restored. Imported content is a starting point and should be reviewed before export.

The writing assistant does not fabricate candidate details. It keeps suggestions separate until the candidate accepts them. AI requests require an administrator-selected provider, a successful Test Connection, AI writing enablement, and candidate consent for external processing. Supported providers are OpenAI, Google Gemini, and local Ollama. Provider keys remain in backend environment variables; no key is sent to the browser or saved in the database. Configure the needed provider in the backend environment without committing secrets:

```text
AI_PROVIDER=gemini
GEMINI_API_KEY=your-google-ai-key
GEMINI_MODEL=gemini-flash-latest
AI_ENABLED=true
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2
```

Only provide the key for the provider you use. `RESUME_AI_API_KEY`, `RESUME_AI_BASE_URL`, and `RESUME_AI_MODEL` remain supported for legacy OpenAI-compatible deployments. In **Builder Management**, admins select provider/model, run a server-side connection test, and enable or disable writing. Admins can also set saved-resume and document-size limits, enable/disable exports, and manage the eight built-in templates. The AI request limit defaults to 20 per candidate per hour.

Resume builder endpoints use the existing JWT and role checks under `/api/resume-builder/*`; administration endpoints use `/api/admin/resume-builder/*`. Candidate resume reads, updates, restore, and exports are owner-scoped. PostgreSQL stores flexible resume snapshots as JSONB. The Alembic revision is in `backend/migrations/versions/20261213_01_resume_builder.py`.

---

## Docker Deployment

To spin up the complete production-ready stack (PostgreSQL database, FastAPI backend, and React frontend) using Docker Compose:

```bash
# From the project root directory:
docker compose up --build
```

- Web Application: **`http://localhost:5173`**
- API & Swagger Docs: **`http://localhost:8000/docs`**
- PostgreSQL: **`localhost:5432`** (`user: resume`, `password: resume_pass`, `db: resume_db`)

---

## Seed Data & Demo Accounts

The database comes pre-seeded with 8 diverse engineering vacancies and an administrator account:

### Demo Accounts

| Role | Email | Password | Privileges |
| :--- | :--- | :--- | :--- |
| **Administrator** | `admin@example.com` | `Admin12345` | Can create & delete vacancies, view all jobs |
| **Candidate** | Register any new account or use `candidate@example.com` | `Candidate123` | Can upload resumes, view ATS scores, get job matches, save jobs |

*You can also use the one-click "Fill Admin" or "Fill Candidate" buttons in the Sign In modal!*

---

## Running Automated Tests

The backend includes a 19-test automated test suite covering unit algorithms, Amharic section labels, name/gender swap invariance, job description parsing, feedback ranking, and REST API endpoints:

```bash
cd backend
python -m pytest -v
```

Expected output:
```
tests/test_api.py::test_health PASSED
tests/test_api.py::test_duplicate_registration_rejected PASSED
tests/test_api.py::test_wrong_password_rejected PASSED
tests/test_api.py::test_upload_requires_auth PASSED
tests/test_api.py::test_upload_and_analyze_resume PASSED
tests/test_api.py::test_job_creation_parses_skills_and_experience_from_description PASSED
tests/test_api.py::test_unsupported_file_type PASSED
tests/test_api.py::test_recommendations_and_job_save PASSED
tests/test_services.py::test_extract_skills_handles_special_characters PASSED
tests/test_services.py::test_aliases_are_normalised PASSED
tests/test_services.py::test_extract_contact PASSED
tests/test_services.py::test_experience_estimation_merges_ranges PASSED
tests/test_services.py::test_analyze_resume_returns_reasonable_score PASSED
tests/test_services.py::test_name_and_gender_swap_does_not_change_ats_score PASSED
tests/test_services.py::test_amharic_resume_section_headings_are_detected PASSED
tests/test_services.py::test_job_description_parses_required_skills_and_experience PASSED
tests/test_services.py::test_skill_match_and_missing PASSED
tests/test_services.py::test_experience_fit PASSED
tests/test_services.py::test_recommender_ranks_relevant_job_first PASSED

======================== 19 passed ========================
```

---

## REST API Reference

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register new candidate account |
| `POST` | `/api/auth/login` | Public | Authenticate user & issue JWT bearer token |
| `GET` | `/api/auth/me` | Authenticated | Retrieve current user profile |
| `POST` | `/api/resumes/upload` | Authenticated | Upload resume file (.pdf, .docx, .txt), parse, and analyze |
| `PUT` | `/api/resumes/{id}/profile` | Owner | Save corrected skills, education, and experience |
| `GET` | `/api/resumes` | Authenticated | List all uploaded resumes for the current user |
| `GET` | `/api/resumes/{id}` | Owner | Retrieve single resume and full diagnostic report |
| `GET` | `/api/resumes/{id}/report.pdf` | Owner | Download the analysis and current job recommendations as a PDF |
| `DELETE`| `/api/resumes/{id}` | Owner | Delete resume from system |
| `GET` | `/api/jobs` | Public | Search and list active vacancies (`?q=`, `?skip=`, `?limit=`) |
| `GET` | `/api/jobs/{id}` | Public | Retrieve detailed job specifications |
| `GET` | `/api/jobs/recommendations/{resume_id}` | Owner | Retrieve top-N ranked job matches with fit breakdown |
| `POST` | `/api/jobs/feedback/recommendation` | Authenticated owner | Label a recommendation relevant or not relevant for personalized ranking |
| `GET` | `/api/jobs/skill-trends` | Public | View skill frequency in job descriptions across the catalog |
| `POST` | `/api/jobs/{id}/save` | Authenticated | Bookmark job to personal portfolio |
| `DELETE`| `/api/jobs/{id}/save` | Authenticated | Remove job from bookmarks |
| `GET` | `/api/jobs/saved/me` | Authenticated | List saved jobs for current user |
| `POST` | `/api/jobs` | Admin | Post new job opportunity (skills normalized) |
| `DELETE`| `/api/jobs/{id}` | Admin | Delete vacancy from catalog |
| `GET` | `/api/health` | Public | Health check |

---

## ATS Scoring & Algorithm Design

### ATS 6-Factor Scoring Model (100 Points Max)

1. **Contact Information (15 pts)**: Email (6 pts) + Phone (5 pts) + LinkedIn/GitHub link (4 pts).
2. **Standard Sections (25 pts)**: Summary (3 pts), Experience (6 pts), Education (5 pts), Skills (5 pts), Projects (4 pts), Certifications (2 pts).
3. **Skill Richness (25 pts)**: $\min(\text{skills}, 15) / 15 \times 25$.
4. **Resume Length (10 pts)**: 300–900 words (10 pts); 150–299 or 901–1300 words (5 pts); otherwise 0 pts.
5. **Quantified Achievements (15 pts)**: $\min(\text{metrics}, 5) / 5 \times 15$ (e.g., "reduced latency by 40%", "5000 users").
6. **Action Verbs (10 pts)**: $\min(\text{verbs}, 5) / 5 \times 10$ (e.g., developed, implemented, optimized).

### Hybrid Recommendation Formulation

$$\text{FinalScore} = 0.55 \times \text{SkillMatch} + 0.30 \times \text{TextSimilarity} + 0.15 \times \text{ExperienceFit}$$

- **SkillMatch**: $\frac{|\text{CandidateSkills} \cap \text{JobRequiredSkills}|}{|\text{JobRequiredSkills}|}$
- **TextSimilarity**: Cosine similarity between TF-IDF vector of resume and vector of job description ($2 \times \text{Title} + \text{Description}$).
- **ExperienceFit**: 1.0 if candidate experience $\ge$ required experience, otherwise $\frac{\text{CandidateExp}}{\text{RequiredExp}}$.

---

## Model Evaluation, Vocabulary & Data Policy

The project documentation includes an annotation guide and fictional annotated resume examples, the implemented skill vocabulary and aliases, a paired name/gender swap check, and the current data handling policy. These materials describe the present rule-based prototype; they are not evidence of production hiring validation or legal review.

- [Annotation guide and annotated test resumes](docs/annotation-guide.md)
- [Skill vocabulary](docs/skill-vocabulary.md)
- [Fairness check: name/gender swap](docs/fairness-test-results.md)
- [Data retention and consent policy](docs/data-retention-and-consent.md)

---

## Troubleshooting & FAQs

- **Port 8000 or 5173 already in use**:
  You can run the backend on a different port using `uvicorn app.main:app --port 8001`, and start the frontend using `npm run dev -- --port 5174`.
- **Database resets**:
  The SQLite database file is located at `backend/resume_analyzer.db`. Running `python seed_jobs.py` will automatically create the tables and seed jobs if they do not exist.
- **Scanned PDF uploads**:
  If a PDF contains scanned image bitmaps without an embedded text layer, the parser returns HTTP status 422 with a message indicating that text cannot be extracted. Upload text-based PDFs, DOCX, or TXT files.

---

*Academic Year 2026/2027 • Mekdela Amba University • Department of Software Engineering*
# resume-analyzer-and-job-recomendation
