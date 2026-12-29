# SkillTrackr 🚀

> Historical MSc documentation: this page describes the original implementation. The retired course CSV files are no longer in the current portfolio branch. See [current setup](README.md) and [catalogue cleanup](docs/commits/ST-010-03/README.md).
**Applied AI system for resume skill extraction and career/course recommendations using a hybrid TypeScript + Python architecture.**

SkillTrackr is a full-stack applied AI project that analyses resumes (PDF/DOCX), extracts skills using NLP, and recommends relevant learning paths and career directions using **embedding-based retrieval** and structured rules.

This repository is intentionally structured as a **production-style multi-service system** (frontend + backend + parsing service + PostgreSQL), and is documented as a **reference implementation** for engineers interested in operationalising NLP and embeddings in real software engineering workflows.

---

## Why SkillTrackr Exists
Keyword-based matching fails when resumes and job roles use different phrasing for the same skill (e.g., *“Node.js”* vs *“JavaScript runtime”*). SkillTrackr was built to demonstrate a practical, engineering-focused approach using:

- **Deterministic skill extraction** via *spaCy PhraseMatcher* with synonym expansion\
- **Semantic matching** using *Sentence Transformers* embeddings\
- **Vector storage and similarity search** using *pgvector* in PostgreSQL\
- Clear separation between **product backend** (TypeScript/Express) and **AI parsing & embedding services** (FastAPI/Python)

The result is a concrete, end-to-end example of **applied NLP + vector retrieval**, rather than a theoretical or keyword-based prototype.

---

## High-Level Architecture
![Original MSc project architecture: React, Express, FastAPI, PostgreSQL and hybrid recommendations](./img/skilltrackr-dissertation-architecture.svg)

[View full-size architecture](./img/skilltrackr-dissertation-architecture.svg) · [Historical diagram](./img/skilltrackr-system-design.png)


### Frontend
- React + Vite + Tailwind\
- User onboarding, profile management, resume upload, and recommendation views

### Backend
- Node.js + Express + TypeScript\
- JWT authentication, profile management, resume upload, orchestration\
- PostgreSQL access via `pg`

### Parsing / Intelligence Service
- FastAPI + Python\
- Resume parsing (PDF/DOCX)\
- Skill extraction using spaCy\
- Embedding generation via Sentence Transformers

### Database
- PostgreSQL with `pgvector` and `pgcrypto` extensions

---

## Data Flow (How It Works)
1. User registers/logs in (JWT) and sets preferences (target role, interests, budget, hours/week, etc.)\
2. Resume (PDF/DOCX) is uploaded to the backend\
3. Backend forwards resume content to the parsing service\
4. Parsing service:
   - extracts skills via spaCy matching (+ synonyms)\
   - generates embeddings for extracted content\
5. Backend performs **pgvector similarity queries** to retrieve relevant courses\
6. Recommendations are returned with *“Why recommended”* explanations and user controls (save / hide / completed)

---

## Key Features
- **Authentication:** JWT-based registration and login\
- **Profile Management:** target role, interests, budget, hours/week, language, image upload\
- **Resume Upload:** secure PDF/DOCX ingestion\
- **Skill Extraction:** spaCy PhraseMatcher with synonym handling\
- **Recommendations:** embedding-based retrieval combined with rules, including:
  - *Why recommended* explanations\
  - Filters\
  - Save / Hide / Completed states\

---

## Project Layout
```bash
.
├─ docker-compose.yml
├─ .env.example
├─ backend/        # Express + TypeScript (API, auth, orchestration, DB access)
├─ parsing/        # FastAPI + spaCy + embeddings (resume parsing + vectorization)
├─ frontend/       # React + Vite + Tailwind (UI)
└─ ops/pgadmin/    # Local ops tooling (optional)
```

## Tech Stack
### Backend (backend/)

**Express + TypeScript:**

**Key dependencies:** express, jsonwebtoken, bcryptjs, multer, pg, uuid

**Scripts**
```
npm run dev      # ts-node-dev
npm run seed
npm run build
npm start
```

**Frontend (frontend/)**
- React + Vite
- Tailwind CSS

**Scripts**
```
npm run dev
npm run build
npm run preview
```

**Parsing Service (parsing/)**
- FastAPI + Uvicorn

**NLP stack:**
- spaCy
- sentence-transformers
- rapidfuzz
- PyMuPDF (PDF parsing)
- python-docx (DOCX parsing)

#### Quick Start (Local)

#### Requirements: Docker + Docker Compose
```
cp .env.example .env
docker compose up --build
```

After services are running, seed the database:
```
docker compose exec backend npm run seed
```

Open the frontend at:

http://localhost:5173

#### Seeding & Embeddings

Seed data lives in:
```
backend/seeds/skills.csv

backend/seeds/courses.csv
```
**Running npm run seed:**
- ingests skills and courses
- generates embeddings via the parsing service
- stores vectors in PostgreSQL using pgvector

If the CSV files are updated, re-running the seed process regenerates embeddings and refreshes recommendations.

### Design Decisions & Trade-offs

**Service separation:** AI parsing and embeddings are handled in Python (FastAPI), while product and orchestration logic remain in TypeScript (Express), improving maintainability and team scalability.

**Embeddings over keywords:** semantic similarity provides more robust matching than keyword-based approaches.

**pgvector in PostgreSQL:** keeps vector search close to the data layer without introducing additional infrastructure complexity.

**Deterministic extraction + semantic retrieval:** combines reliable rule-based extraction with flexible embedding-based matching.

### Notes on Commit History

This repository was consolidated and published after initial MSc submission and subsequent refactoring and cleanup. The commit history reflects a post-project import and stabilisation pass.

### Reference / Deep Dive

**Technical Deep Dive:** “Building SkillTrackr: A Full Technical Deep Dive into My AI-Powered Resume Skill Extraction” (Medium)

Link: https://medium.com/@sopnonill87/building-skilltrackr-a-full-technical-deep-dive-into-my-ai-powered-resume-skill-extraction-fe335e1e6f62

### Summary

SkillTrackr is a publicly documented, end-to-end applied AI system demonstrating how to operationalise resume parsing, skill extraction, and embedding-based recommendation in a production-style architecture.

It is intended both as:
- A usable career/course recommendation prototype, and
- A reference implementation for engineers building NLP and vector retrieval systems.
