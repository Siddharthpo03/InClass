# 🎓 InClass — Enterprise AI & Biometric Attendance Management System

<div align="center">

```
    ____     ________
   /  _/___ / ____/ /___ ________ _____
   / // __ \/ /   / / __ `/ ___/ ___/
 _/ // / / / /___/ / /_/ (__  |__  )
/___/_/ /_/\____/_/\__,_/____/____/
```

**Multi-Modal Biometric, Anti-Spoof Liveness, Geofenced & Real-Time Attendance Platform for Educational Institutions**

[![Node.js](https://img.shields.io/badge/Node.js-22.x-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19.1-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Express](https://img.shields.io/badge/Express-5.1-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![FastAPI](https://img.shields.io/badge/FastAPI-InsightFace-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![WebAuthn](https://img.shields.io/badge/WebAuthn-FIDO2-4285F4?style=for-the-badge&logo=fido&logoColor=white)](https://webauthn.io/)
[![Socket.io](https://img.shields.io/badge/Socket.io-4.8-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://socket.io/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue?style=for-the-badge)](https://opensource.org/licenses/ISC)

[Overview](#-executive-overview) • [Biometric Pipeline](#-multi-layer-verification--anti-spoofing-pipeline) • [Architecture](#%EF%B8%8F-architecture--system-design) • [Features](#-core-features-by-role) • [Quick Start](#-local-development-setup) • [API & Sockets](#-api--real-time-events) • [Deployment](#-deployment--operations)

</div>

---

## 🌟 Executive Overview

Traditional university attendance systems suffer from roll-call delays, proxy attendance, photo/video spoofing, shared credentials, and client-clock tampering. **InClass** is a full-stack institutional attendance platform built to eliminate attendance fraud without slowing down the classroom.

InClass combines **five independent verification signals** under a **server-authoritative session engine**:

1. **Timed Classroom Session Codes**: Server-generated codes valid for 15–300 seconds, judged strictly against the PostgreSQL server clock (with an automatic background sweeper marking non-responders `absent` on close).
2. **Dual-Engine Face Recognition**: Client-side edge detection (`face-api.js`) paired with a Python **FastAPI + InsightFace (`buffalo_l`) + ONNX Runtime** microservice generating **512-dimensional face embeddings** matched via **PostgreSQL `pgvector`** cosine similarity.
3. **Active + Passive Liveness Anti-Spoofing**:
   - **Active Challenge**: Randomized head-turn sequence (`left` / `right`) bound to a short-lived signed JWT (`challengeToken`) and verified using 5-point facial landmark yaw geometry.
   - **Passive Texture Defense**: **MiniFASNetV2 ONNX** anti-spoofing neural model checking for screen/paper spoof artifacts, multi-face detection, and face-size jumps across frames.
4. **FIDO2 / WebAuthn Platform Passkeys**: Hardware-backed device verification (Touch ID, Face ID, Windows Hello, Android Biometrics) via `@simplewebauthn`.
5. **Dynamic Haversine GPS Geofencing**: Verifies student distance relative to the faculty session center (with accuracy compensation and configurable `flag` or `block` enforcement).

---

## 🧠 Multi-Layer Verification & Anti-Spoofing Pipeline

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 1. BROWSER CLIENT (React 19 + Vite SPA)                                      │
│                                                                              │
│  [1] Student enters active class code -> POST /api/attendance/challenge      │
│  [2] Receives signed JWT challenge (e.g. turn RIGHT then LEFT, expires 180s) │
│  [3] face-api.js guides face framing & captures center + turn frames + GPS   │
└───────────────────────────────────────┬──────────────────────────────────────┘
                                        │ HTTPS POST /api/attendance/mark
                                        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 2. EXPRESS 5 API GATEWAY (Node.js 22)                                        │
│                                                                              │
│  [4] Checks enrollment & DB clock (code_expires_at > NOW() + submit grace)   │
│  [5] Verifies signed challengeToken matches (userId, sessionId, steps)       │
│  [6] Sends frames -> Python FastAPI AI Microservice (/verify-liveness)       │
└───────────────────────────────────────┬──────────────────────────────────────┘
                                        │ Internal HTTP (127.0.0.1:8000)
                                        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 3. PYTHON AI MICROSERVICE (FastAPI + InsightFace + ONNX Runtime)             │
│                                                                              │
│  [7] RetinaFace / buffalo_l detects landmarks & computes 512d embeddings     │
│  [8] Checks cosine similarity against enrolled vector in pgvector            │
│  [9] Validates yaw ratio order (center -> turn 1 -> turn 2) + no size jump   │
│ [10] MiniFASNetV2.onnx scores real-skin probability vs photo/screen spoof    │
└───────────────────────────────────────┬──────────────────────────────────────┘
                                        │ Result + confidence + flags
                                        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 4. GEOFENCE, PERSISTENCE & REAL-TIME BROADCAST                               │
│                                                                              │
│ [11] Haversine distance check vs faculty coords (flag or block mode)         │
│ [12] Writes row into attendance (UNIQUE(session_id, student_id))             │
│ [13] Emits Socket.io live event to Faculty Session Monitor room              │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Why Dual-Engine Biometrics?
- **In-Browser (`face-api.js`)**: Gives students real-time visual framing feedback and filters empty/uncentered camera captures before network upload, conserving server CPU and bandwidth.
- **Server-Side (`InsightFace buffalo_l` + `MiniFASNetV2` + `pgvector`)**: Ensures biometric decisions can never be bypassed or spoofed from modified client code, executing 512-d ArcFace embedding extraction and vector similarity search securely on the server.

---

## 🏗️ Architecture & System Design

```mermaid
graph TD
    subgraph Client ["Client Browser (React 19 + Vite SPA)"]
        UI[Student / Faculty / Admin Portals]
        Edge[face-api.js TinyFaceDetector]
        WebAuthn[WebAuthn Browser API]
        Geo[Geolocation API]
        WSClient[Socket.io Client]
    end

    subgraph Backend ["API & Real-Time Tier (Node.js 22 + Express 5)"]
        API[Express REST Gateway]
        WS[Socket.io Server + Room Auth]
        Sweeper[Session Expiry Sweeper & Signup Cleanup]
        Mailer[Nodemailer Gmail OTP Service]
        Media[HMAC-Signed Media Server /uploads]
    end

    subgraph AI ["AI Face Microservice (Python FastAPI)"]
        FastAPI[Uvicorn / FastAPI]
        Insight[InsightFace buffalo_l ONNX]
        Liveness[MiniFASNetV2 Anti-Spoof + Yaw Check]
    end

    subgraph Data ["Data Layer (PostgreSQL 14+)"]
        PG[(PostgreSQL Database)]
        PGV[pgvector vector-512 + IVFFlat Index]
    end

    UI -->|HTTPS REST + JWT| API
    Edge -->|Cropped Frames| UI
    WebAuthn -->|FIDO2 Assertion| UI
    Geo -->|Lat / Lng / Accuracy| UI
    WSClient <-->|WSS / Polling + JWT| WS

    API -->|Internal HTTP| FastAPI
    FastAPI --> Insight
    FastAPI --> Liveness
    FastAPI -->|SQL + Vector Similarity| PG
    API -->|pg Pool + SSL| PG
    PG --- PGV
    Sweeper -->|SKIP LOCKED Sweep| PG
    Sweeper -->|session:ended| WS
```

---

## ✨ Core Features by Role

### 👨‍🎓 Student Portal
- **Guided 3-Step Registration & Biometric Onboarding**: Account details, dynamic college/department search, role metadata (`roll_no`, `section`, `semester`, `college_id_number`), email OTP verification (6-digit, 10-minute TTL, 5-attempt lockout), DPDP-compliant biometric consent capture, and 4-pose (`front`, `left`, `right`, `up`) face embedding enrollment.
- **Live Active Sessions & Check-In**: Real-time session alerts for enrolled/approved courses, classroom code entry, randomized active + passive liveness check, GPS location capture, and WebAuthn passkey support.
- **Course Discovery & Attendance Analytics**: Browse department/institution courses, request enrollment, inspect per-course attendance percentages, deficiency status (`<75%` indicators), and historical status breakdowns (`present`, `late`, `absent`, `excused`, `flagged`).
- **Attendance Correction Requests**: Submit post-session attendance review requests (`/api/reports/expired-code`) within the configurable review window (`ATTENDANCE_REQUEST_DAYS`, default 7 days).
- **Account Security Controls**: Self-service profile & cropped photo updates, password reset via email OTP, password change, recent login history (`login_events` tracking device/IP/new device alerts), and **Sign Out Everywhere** (`POST /api/auth/logout-all`).

### 👨‍🏫 Faculty Command Center
- **Course & Roster Lifecycle**: Create/edit/archive courses (`planned_classes`, `section`, `semester`, `academic_year`), approve/reject student enrollment requests, and manage pending student accounts.
- **One-Click Timed Session Engine**: Launch live attendance windows (`15–300s`) with unique active session codes and optional classroom GPS geofence coordinates & radius (`5–5000m`).
- **Real-Time Live Session Monitor**: Live Socket.io roster updates as students check in, flagged-attendance review (`outside_geofence`, `low_gps_accuracy`, `location_unavailable`, `liveness_failed`), manual attendance overrides, and early session termination.
- **Automatic Absentee Reconciliation**: When a session timer expires (after the in-flight AI grace period) or faculty ends a session early, all approved students without a check-in record are atomically marked `absent` (`marked_by = 'system'`).
- **Attendance Request Queue**: Approve or reject student expired-code/missed-check-in requests with faculty response notes and automatic audit trail logging.

### 🛡️ Two-Tier Admin Portal (`/inclass/admin`)
- **Isolated Entry & Scoped Governance**: Dedicated `/inclass/admin/login` gateway supporting an optional pre-gate passphrase (`ADMIN_GATE_PASSPHRASE`) plus admin JWT authentication (`12h` expiry). Supports **Global InClass Admins** (`college_id IS NULL`) and **Institution Admins** (scoped to a single `college_id`).
- **Faculty Verification Queue**: Review pending faculty registrations with signed photo previews, employee IDs, designations, and one-click approval/rejection reasons.
- **User Governance & Audit Visibility**: View platform totals, inspect login events, toggle user active/disabled states (immediately revoking active sessions), and review `audit_logs`.

---

## 🛠️ Complete Tech Stack

| Layer | Technologies & Libraries | Purpose |
|---|---|---|
| **Frontend SPA** | React `19.1.1`, Vite `5.4.21`, React Router `7.9.4`, CSS Modules | Code-split SPA with lazy routes, light/dark themes, responsive PC/mobile UI |
| **Client Biometrics & Realtime** | `face-api.js` `0.22.2`, `@simplewebauthn/browser` `13.2.2`, `socket.io-client` `4.7.5`, `axios` `1.12.2`, `react-window` `1.8.11` | In-browser face framing, FIDO2 passkeys, virtualized lists, live sockets |
| **Backend Gateway** | Node.js `22.x`, Express `5.1.0`, Socket.io `4.8.1`, `pg` `8.16.3`, `pgvector` `0.2.1` | REST API, WebSockets, background session/cleanup jobs, connection pooling |
| **Security & Media** | `@simplewebauthn/server` `9.0.3`, `jsonwebtoken` `9.0.2`, `bcrypt` `6.0.0`, `helmet` `8.1.0`, `express-rate-limit` `8.2.1`, `multer`, `sharp`, `nodemailer` | Revocable JWTs, AES-256 helpers, HMAC media URLs, rate limiting, SMTP OTPs |
| **AI Face Microservice** | Python, FastAPI `0.115.12`, Uvicorn `0.34.2`, InsightFace `0.7.3` (`buffalo_l`), `onnxruntime` `>=1.20.0`, `opencv-python-headless` `4.11.0.86`, `MiniFASNetV2.onnx` | Face quality checks, 512d vector embeddings, head-turn yaw + passive anti-spoof |
| **Database** | PostgreSQL `14+` with `vector` (`pgvector` `0.4.1`) & `float8[]` fallback | Relational data + IVFFlat cosine similarity search (`<=>`) |
| **Observability & QA** | `winston` `3.19.0`, `pino` `10.3.1`, `@sentry/node` `10.42.0`, `prom-client` `15.1.3`, Jest `29.7.0`, Supertest `7.2.2`, k6, ESLint `9.x`, Husky | Structured logs, Prometheus `/metrics`, Sentry tracing, unit/load/smoke tests |

---

## 📁 Repository Layout

```
InClass/
├── .github/workflows/
│   └── lint.yml                         # CI ESLint workflow (frontend + backend on Node 22)
├── scripts/
│   └── generate-audit-excel.js          # Generates Excel compliance/audit workbook (xlsx)
├── smoke-test.js                        # Production/local API endpoint smoke test suite
├── test-face-recognition.js             # End-to-end face recognition verification script
├── Dockerfile                           # Backend container definition
├── fly.toml                             # Fly.io deployment manifest
├── render.yaml                          # Render Blueprint (backend, static frontend, Postgres)
│
├── frontend/                            # React 19 + Vite 5 SPA
│   ├── public/models/                   # Client-side face-api.js tiny_face_detector weights
│   ├── src/
│   │   ├── components/                  # Navigation, Footer, PageLayout, admin/faculty/student/biometrics UI
│   │   ├── contexts/                    # AuthContext, ThemeContext, LanguageContext
│   │   ├── hooks/                       # useAuth, useDarkMode, useDeviceChecks, socket hooks
│   │   ├── pages/                       # Homepage, Login, Register, Onboard, Student, Faculty, Admin, Legal/Docs
│   │   ├── services/                    # biometricsApi.js
│   │   ├── styles/                      # designTokens.css, global.css
│   │   ├── utils/                       # apiClient.js, apiConfig.js, onboardingSession.js, perfUtils.js
│   │   └── App.jsx                      # Route table, lazy loading & ErrorBoundaries
│   ├── vite.config.js                   # Manual chunks (tensorflow, webauthn, router, socket, windowing)
│   └── package.json
│
└── backend/                             # Express 5 API + Socket.io + Background Services
    ├── .github/workflows/deploy.yml     # Automated EC2 SSH deploy + smart PM2 restart
    ├── ai_service/                      # Python FastAPI Face & Anti-Spoof Microservice
    │   ├── app/
    │   │   ├── core/config.py           # Thresholds, liveness yaw/blur/brightness settings
    │   │   ├── models/schemas.py        # Pydantic request/response contracts
    │   │   ├── services/
    │   │   │   ├── face_pipeline.py     # InsightFace buffalo_l loader, quality checks, embedding averaging
    │   │   │   ├── liveness.py          # Active head-turn yaw geometry + MiniFASNetV2.onnx anti-spoof
    │   │   │   └── vector_store.py      # PostgreSQL pgvector IVFFlat search & embedding persistence
    │   │   └── main.py                  # FastAPI endpoints (/health, /register-face, /verify-face, /verify-liveness)
    │   ├── requirements.txt
    │   └── start.sh                     # Production EC2 launcher reading backend .env
    ├── certs/                           # AWS RDS CA certificate bundle (global-bundle.pem)
    ├── config/                          # database.js (pgvector + native float8[] fallback), s3.js
    ├── jobs/                            # duplicateDetection.js
    ├── middleware/                      # auth.js, biometricAuth.js, errorHandler.js, rateLimiter.js, upload/faceUpload.js
    ├── migrations/                      # Idempotent upgrades (002 through 007)
    ├── routes/                          # admin, attendance, auth, biometrics, faculty, fingerprintRecognition, registrations, reports, student
    ├── scripts/                         # createAdmin, listAdmins, deleteAdmin, validate-no-hardcoded-secrets, DB setup
    ├── seeds/                           # Demo institutional seed data (demo_nitw.sql)
    ├── services/                        # aiFaceClient.js, sessionService.js, cleanupService.js
    ├── tests/                           # Jest integration tests & k6 load tests
    ├── utils/                           # crypto, email, geo, livenessChallenge, logger, mediaUrl, metrics, otp, sessionGuard, sms
    ├── schema.sql                       # PostgreSQL Schema v3.0 (tables, constraints, triggers, colleges/departments seeds)
    ├── app.js                           # Express app, Helmet, CORS, rate limiting, mounted routes
    ├── server.js                        # HTTP + Socket.io server + background sweepers
    └── package.json
```

---

## ⚙️ Local Development Setup

### Prerequisites
- **Node.js** `22.x` (`v20+` supported) & **npm**
- **Python** `3.10`–`3.12` (with `pip` and `venv`)
- **PostgreSQL** `14+` (with `pgvector` extension recommended; falls back automatically to native `float8[]` cosine distance if `pgvector` is absent)

### 1. Database Setup (PostgreSQL)

Create a database and apply the master v3.0 schema (includes pre-seeded global universities/colleges and departments):

```bash
psql "$DATABASE_URL" -f InClass/backend/schema.sql
```

If upgrading an existing pre-v3.0 database, run migrations `002` through `007` in order instead:

```bash
psql "$DATABASE_URL" -1 -f InClass/backend/migrations/002_schema_upgrade.sql
psql "$DATABASE_URL" -1 -f InClass/backend/migrations/003_pending_signup.sql
psql "$DATABASE_URL" -1 -f InClass/backend/migrations/004_student_profile.sql
psql "$DATABASE_URL" -1 -f InClass/backend/migrations/005_auth_security.sql
psql "$DATABASE_URL" -1 -f InClass/backend/migrations/006_faculty_tools.sql
psql "$DATABASE_URL" -1 -f InClass/backend/migrations/007_admin_and_devices.sql
```

### 2. Configure & Start the Python AI Face Service

```bash
cd InClass/backend/ai_service
python -m venv .venv

# Windows:
.venv\Scripts\activate
# macOS / Linux:
source .venv/bin/activate

pip install -r requirements.txt

# Set your Postgres connection string and start FastAPI on port 8000
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

> On first startup, `ai_service` automatically ensures the `vector` extension & IVFFlat index, loads **InsightFace `buffalo_l`**, and downloads the SHA-256-verified **MiniFASNetV2.onnx** (~1.7 MB) anti-spoofing model to `~/.insightface/models/antispoof/`.

### 3. Configure & Start the Node.js Backend

```bash
cd InClass/backend
cp .env.example .env
npm install
```

Generate cryptographically strong secrets for `.env` (required on startup — the server fails fast if `JWT_SECRET`, `BIOMETRIC_ENCRYPTION_KEY`, or `DATABASE_URL` are missing/weak):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Create an initial Administrator account and start the API server:

```bash
npm run create-admin
npm run server   # development with nodemon (or `npm start` for production)
```

Verify health endpoints:
```bash
curl http://127.0.0.1:4000/health
curl http://127.0.0.1:8000/health
```

### 4. Configure & Start the Frontend SPA

```bash
cd InClass/frontend
npm install
```

To point Vite dev mode at your local backend instead of the default production origin (`https://api.inclass.siddharthp.com`), create `InClass/frontend/.env.development.local`:

```env
VITE_API_BASE_URL=http://localhost:4000/api
```

Then run:
```bash
npm run dev
```
Open `http://localhost:5173`.

---

## 🔑 Environment Configuration Reference

### Backend (`InClass/backend/.env`)

| Variable | Required | Description | Default / Example |
|---|---|---|---|
| `PORT` | No | Express + Socket.io listening port | `4000` |
| `NODE_ENV` | Yes | `development` \| `production` \| `test` | `development` |
| `DATABASE_URL` | **Yes** | PostgreSQL connection URI | `postgresql://postgres:pass@localhost:5432/inclass` |
| `JWT_SECRET` | **Yes** | Min 32-char secret for login/challenge tokens | 64-char hex string |
| `BIOMETRIC_ENCRYPTION_KEY` | **Yes** | Min 32-char (64 hex chars) key for AES-256-GCM | 64-char hex string |
| `FRONTEND_URL` | **Prod** | Allowed CORS frontend origin | `https://inclass.siddharthp.com` |
| `SOCKET_ORIGINS` | **Prod** | Comma-separated Socket.io CORS allowlist | `http://localhost:5173` |
| `WEBAUTHN_RP_ID` | **Prod** | Relying Party domain for FIDO2 passkeys | `localhost` / `inclass.siddharthp.com` |
| `WEBAUTHN_ORIGIN` | No | Expected WebAuthn origin URL | `https://inclass.siddharthp.com` |
| `EMAIL_USER` / `EMAIL_PASS` | OTP | Gmail address & 16-char Google App Password for OTPs | `user@gmail.com` |
| `ALLOWED_EMAIL_DOMAINS` | No | Comma-separated college email domain restriction | `@mgit.ac.in,@college.edu` |
| `AI_FACE_SERVICE_URL` | No | Python AI microservice base URL | `http://127.0.0.1:8000` |
| `AI_FACE_AUTO_START` | No | Set `false` when AI service is managed by PM2/Docker | `true` |
| `AI_FACE_TIMEOUT_MS` | No | Request timeout for `/verify-face` (ms) | `15000` |
| `AI_FACE_ENROLL_TIMEOUT_MS` | No | Request timeout for multi-image `/register-face` (ms) | `45000` |
| `AI_LIVENESS_TIMEOUT_MS` | No | Request timeout for `/verify-liveness` (ms) | `25000` |
| `LIVENESS_MODE` | No | Active+passive liveness enforcement (`off` \| `flag` \| `block`) | `flag` |
| `LOGIN_LIVENESS_MODE` | No | Optional liveness override for login scope | Inherits `LIVENESS_MODE` |
| `GEOFENCE_MODE` | No | Geofence violation behavior (`flag` \| `block`) | `flag` |
| `ATTENDANCE_REQUEST_DAYS` | No | Days after a session a student can submit an override request | `7` |
| `SIGNUP_PENDING_HOURS` | No | Hours before incomplete signups are purged | `24` |
| `SUBMIT_GRACE_SECONDS` | No | Server grace window after expiry for in-flight checks | `20` |
| `MEDIA_URL_SECRET` | No | HMAC secret for signing `/uploads/*` URLs | Defaults to `JWT_SECRET` |
| `ADMIN_GATE_PASSPHRASE` | No | Optional pre-gate passphrase for `/inclass/admin/login` | `null` |
| `DATABASE_SSL` / `DATABASE_CA_CERT` | Cloud DB | Enable SSL and specify CA bundle (e.g. `./certs/global-bundle.pem`) | Auto on RDS/Render |
| `ENABLE_METRICS` | No | Enable Prometheus metrics at `GET /metrics` | Unset (disabled) |
| `SENTRY_DSN` | No | Enable Sentry error & performance tracking | Unset (disabled) |

### AI Microservice (`InClass/backend/ai_service` env)

| Variable | Description | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL URI with `pgvector` | `postgresql://postgres:postgres@127.0.0.1:5432/inclass` |
| `FACE_SIMILARITY_THRESHOLD` | Minimum cosine similarity to accept a face match | `0.35` |
| `ANTISPOOF_ENABLED` | Enable MiniFASNetV2 passive anti-spoof model | `true` |
| `LIVENESS_MIN_REAL_SCORE` | Minimum real-face score (`0..1`) from MiniFASNetV2 | `0.5` |
| `LIVENESS_MIN_YAW` | Minimum normalized nose-offset yaw for head turns | `0.15` |
| `LIVENESS_TURN_SIMILARITY_FACTOR` | Similarity multiplier allowed while head is turned | `0.75` |
| `LIVENESS_MAX_AREA_RATIO` | Max bounding-box area jump ratio across frames | `2.2` |
| `MIN_BRIGHTNESS` / `MIN_BLUR` | Quality gates for enrollment captures | `20.0` / `50.0` |

---

## 📡 API & Real-Time Events

### Core REST Endpoints

| Domain | Base Path | Key Endpoints |
|---|---|---|
| **Auth & Security** | `/api/auth` | `POST /register`, `POST /login`, `GET /check-email`, `GET/PUT /profile`, `GET /colleges`, `GET /departments`, `POST /send-otp`, `POST /verify-otp`, `POST /forgot-password`, `POST /reset-password`, `POST /change-password`, `POST /logout-all` |
| **Attendance** | `/api/attendance` | `POST /challenge` (issue signed head-turn token), `POST /mark` (code + liveness frames + GPS), `POST /forfeit` |
| **Biometrics** | `/api/biometrics` | `POST /consent`, `GET /status`, `POST /face/enroll`, `POST /face/verify`, `POST /webauthn/register/{options,complete}`, `POST /webauthn/auth/{options,complete}` |
| **Student** | `/api/student` | `GET /active-sessions` *(never leaks session codes)*, `GET /attendance-history`, `GET /attendance-stats`, `GET /course-catalog`, `GET /my-courses` |
| **Registrations** | `/api/registrations` | `POST /`, `GET /my-registrations`, `GET /pending`, course enrollment approvals & rejections |
| **Faculty** | `/api/faculty` | `POST /courses`, `PATCH /courses/:courseId`, `POST /courses/:courseId/archive`, `POST /start-session`, `GET /sessions/:id`, `POST /sessions/:id/end`, `GET /sessions/:id/attendance`, `POST /manual-attendance`, `GET /pending-students`, `POST /pending-students/:id/{approve,reject}` |
| **Reports / Requests** | `/api/reports` | `POST /expired-code`, `GET /my-requests`, `GET /expired-codes`, `POST /expired-code/:id/{approve,reject}` |
| **Admin** | `/inclass/admin` | `POST /login/verify-gate`, `POST /login`, `GET /dashboard`, `GET /approvals`, `PATCH /users/:id/approval`, `GET /users`, `PATCH /users/:id/active` |
| **AI Microservice** | `:8000` | `GET /health`, `POST /register-face`, `POST /recognize-face`, `POST /verify-face`, `POST /verify-liveness` |
| **Operations** | Root | `GET /health`, `GET /api/health`, `GET /metrics` (Prometheus) |

### Socket.io Real-Time Channels (`backend/socket.js`)
All Socket.io connections enforce JWT verification and `token_version` validation on handshake, plus database-verified room authorization:
- **`joinSession` / `join:session`**: Faculty owners and admins join `session:{id}` to receive live check-in streams (`attendance:*`).
- **`joinClass`**: Enrolled, approved students and course faculty join `class_{id}` for session start & `session:ended` broadcasts.
- **`join:faculty` / `join:student` / `join:admin` / `join:college` / `join:department`**: Scoped rooms enforcing ownership checks before joining.

---

## 🔒 Security Highlights

- **Fail-Fast Boot Checks (`app.js` & `db.js`)**: Refuses to start in any environment without valid `DATABASE_URL`, `JWT_SECRET` (≥ 32 chars), and `BIOMETRIC_ENCRYPTION_KEY` (≥ 32 chars), and enforces `WEBAUTHN_RP_ID` in production.
- **Instant Global Session Revocation (`sessionGuard.js`)**: Every JWT embeds `tv` (`token_version`). Password changes, resets, `logout-all`, or admin account deactivation bump `token_version`, invalidating every existing REST token and Socket.io session across all devices.
- **HMAC-Signed Media URLs (`mediaUrl.js`)**: Uploaded user photos under `/uploads/*` return `403` unless accompanied by a valid HMAC-SHA256 `exp` + `sig` signature issued by the API.
- **Strict CORS & Headers**: Helmet CSP/HSTS/anti-clickjacking headers + strict origin allowlists across Express REST and Socket.io (no wildcard `*` origin).
- **Automated Hygiene**: Background jobs purge unverified signups older than `SIGNUP_PENDING_HOURS` (`cleanupService.js`) and reconcile expired attendance sessions using `FOR UPDATE SKIP LOCKED` (`sessionService.js`) for multi-instance safety.

---

## 🚀 Deployment & Operations

### Production Architecture (AWS EC2 + AWS RDS + Static SPA Host)
1. **Frontend SPA**: Built with `cd InClass/frontend && npm run build` (producing code-split Terser-minified chunks in `dist/`) and served over HTTPS (`https://inclass.siddharthp.com`).
2. **Backend & AI Service (AWS EC2 Ubuntu + PM2)**:
   - Express API runs as `inclass-backend` on port `4000` (`AI_FACE_AUTO_START=false` when managed separately).
   - Python FastAPI service runs on `127.0.0.1:8000` via `InClass/backend/ai_service/start.sh` (`ai-face-service` in PM2).
   - GitHub Actions workflow (`InClass/backend/.github/workflows/deploy.yml`) automates SSH deployment on push to `main`, selectively restarting `ai-face-service` only when `ai_service/` changes to avoid unnecessary model reload downtime.
3. **Database**: Managed PostgreSQL (e.g., AWS RDS) with `pgvector` enabled and TLS verified via `InClass/backend/certs/global-bundle.pem`.

### Containers & PaaS Manifests
- **Docker**: `InClass/Dockerfile` & `InClass/backend/Dockerfile` (Node 22 bookworm-slim + Python/InsightFace runtime as non-root `nodejs` user with `/health` healthcheck).
- **Fly.io**: `InClass/fly.toml` configured for port `4000`, TLS, TCP healthchecks, and Prometheus metrics on `:9090/metrics`.
- **Render**: `InClass/render.yaml` Blueprint covering `inclass-backend`, `inclass-frontend`, and `inclass-db`.

### Administrative & Utility Scripts

```bash
# Manage administrators (from InClass/backend)
npm run create-admin
npm run list-admins
npm run delete-admin

# Generate compliance & audit Excel workbook (from InClass/)
npm run audit:excel

# Scan codebase for accidental hardcoded secrets (from InClass/backend)
node scripts/validate-no-hardcoded-secrets.js
```

---

## 🧪 Testing & Quality Assurance

```bash
# 1. Lint both frontend and backend (matches CI .github/workflows/lint.yml)
cd InClass
npm run lint

# 2. Frontend production build check
cd InClass/frontend
npm run build

# 3. Backend Jest + Supertest suite
cd InClass/backend
npx jest

# 4. API Smoke Tests (against local or live API)
cd InClass
API_BASE_URL=http://127.0.0.1:4000/api TOKEN=<jwt> node smoke-test.js

# 5. k6 Load Testing
cd InClass/backend
npm run load:test
```

---

## 📜 License & Acknowledgments

- **License**: Distributed under the **ISC License**.
- **Built With**:
  - [InsightFace](https://github.com/deepinsight/insightface) & [ONNX Runtime](https://onnxruntime.ai/) — Deep facial recognition embeddings
  - [Silent-Face-Anti-Spoofing / MiniFASNetV2](https://github.com/yakhyo/face-anti-spoofing) — Passive presentation-attack detection
  - [pgvector](https://github.com/pgvector/pgvector) — High-speed vector similarity indexing in PostgreSQL
  - [SimpleWebAuthn](https://simplewebauthn.dev/) — FIDO2 / WebAuthn passkey infrastructure
  - [face-api.js](https://github.com/justadudewhohacks/face-api.js) — Browser-side edge face detection
