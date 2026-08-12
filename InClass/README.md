# 🎓 InClass — Enterprise AI & Biometric Attendance Management System

<div align="center">

```
  _____        _____ _                 
 |_   _|      / ____| |                
   | |  _ __ | |    | | __ _ ___  ___  
   | | | '_ \| |    | |/ _` / __|/ __| 
  _| |_| | | | |____| | (_| \__ \ (__  
 |_____|_| |_|\_____|_|\__,_|___/\___| 
                                       
```

**Next-Generation Multi-Modal Biometric & Real-Time Attendance Management Platform for Educational Institutions**

[![Node.js](https://img.shields.io/badge/Node.js-v22.x-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-v19.0-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-v5.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Express](https://img.shields.io/badge/Express-v5.1-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![FastAPI](https://img.shields.io/badge/FastAPI-InsightFace-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![WebAuthn](https://img.shields.io/badge/WebAuthn-FIDO2-4285F4?style=for-the-badge&logo=fido&logoColor=white)](https://webauthn.io/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)
[![Status](https://img.shields.io/badge/Status-Production--Ready-brightgreen.svg?style=for-the-badge)]()
[![License](https://img.shields.io/badge/License-ISC-blue.svg?style=for-the-badge)](LICENSE)

[Architecture](#-architecture--system-design) • [Key Features](#-key-features) • [Quick Start](#-quick-start-guide) • [API Specification](#-api--real-time-events) • [Security](#-biometric--security-architecture) • [Troubleshooting](#-troubleshooting--faqs)

---

</div>

## 🌟 Executive Overview

Traditional attendance management in universities and higher education is plagued by manual roll calls, time waste, proxy attendance, and unverified paper registers. **InClass** is an enterprise-grade, full-stack platform designed to revolutionize institutional attendance tracking.

By fusing **dual-engine deep learning face recognition**, **FIDO2 / WebAuthn platform biometrics** (Touch ID, Face ID, Windows Hello), **GPS geofencing**, and **real-time Socket.io WebSockets**, InClass guarantees tamper-proof attendance verification within seconds.

> **Mission**: Provide an effortless, millisecond-latency, zero-fraud attendance experience for students and faculty while equipping institution administrators with compliance reporting and granular governance.

---

## ✨ Key Features & Highlights

### 🧠 Dual-Engine AI Face Recognition Pipeline
* **Client-Side Edge Pre-processing**: Instant face detection, facial landmark alignment, and quality validation powered by `face-api.js` (`@vladmandic/face-api`) directly inside the user browser.
* **Server-Side AI Microservice**: High-accuracy **InsightFace** & **ONNXRuntime** Python FastAPI engine extracting **512-dimensional facial vector embeddings**.
* **Sub-Millisecond Vector Database Search**: Fast vector similarity matching powered by **PostgreSQL `pgvector`** extension utilizing Cosine Distance (`<=>`) vector indexes.

### 🔑 FIDO2 / WebAuthn Passwordless Authentication
* Hardware-grade biometric check-in using **Apple Touch ID / Face ID**, **Android Biometrics**, **Windows Hello**, and **YubiKey** security keys via `@simplewebauthn`.
* Cryptographically signed challenge-response verification eliminating identity theft and credential sharing.

### 📍 Dynamic GPS Geofencing
* Geographic boundary check verifying that student device location coordinates fall within a strict, faculty-configured classroom radius (e.g., 50 meters) at the moment of submission.

### ⚡ Real-Time WebSockets Roster Engine (Socket.io)
* Live dashboard updates streaming active student check-ins straight to the faculty dashboard with zero page reloads.
* Instant broadcasting of session timers, dynamic QR/PIN refresh tokens, manual attendance overrides, and fingerprint registration approval alerts.

### 🎓 Multi-Role Institutional Portals
* 👨‍🎓 **Student Hub**: Biometric registration, active class check-in, personal attendance analytics, deficiency risk warnings (<75%), and manual override assist requests.
* 👨‍🏫 **Faculty Command Dashboard**: Course & timetable manager, one-click timed session generation (QR/PIN code generator), real-time live attendance feed, and manual attendance modification.
* 🛡️ **Passphrase-Gated Admin Portal**: Isolated under `/inclass/admin`, requiring a two-tier authentication protocol (Passphrase Gateway + JWT Admin role). Controls users, monitors database diagnostics, system health, and audit logs.

### 📊 Automated Compliance Reporting & Analytics
* Instant Excel audit report generation via Node.js CLI script (`scripts/generate-audit-excel.js`) utilizing `xlsx`.
* Visual percentage metrics, course completion indicators, and attendance deficiency triggers.

---

## 🏗️ Architecture & System Design

### High-Level System Topology

```mermaid
graph TD
    subgraph Client Layer
        A[React 19 + Vite Frontend SPA]
        A1[Client-Side face-api.js]
        A2[WebAuthn Browser API]
    end

    subgraph API Gateway & Core Server
        B[Express.js 5.1 REST API]
        C[Socket.io Real-Time Event Server]
        M1[JWT Authentication & RBAC]
        M2[AES-256 Crypto Engine]
        M3[Winston & Prometheus Observability]
    end

    subgraph AI Microservice Layer
        D[Python FastAPI Microservice]
        D1[InsightFace Deep Learning Engine]
        D2[ONNXRuntime Execution Context]
    end

    subgraph Data & Storage Layer
        E[(PostgreSQL 14+ Database)]
        E1[pgvector 512d Indexing]
    end

    A -->|HTTPS REST API| B
    A -->|WSS WebSockets| C
    A1 -->|Raw Image Capture| A
    A2 -->|FIDO2 Signature| A

    B --> M1
    B --> M2
    B --> M3

    B -->|HTTP Internal Proxy| D
    D --> D1 --> D2
    D -->|Vector Similarity Query| E
    B -->|pg Connection Pool| E
```

### Biometric Face Recognition Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant Browser as React Frontend
    participant NodeAPI as Express Backend
    participant AIService as FastAPI AI Microservice
    participant Postgres as PostgreSQL (pgvector)

    Student->>Browser: Opens Attendance Camera
    Browser->>Browser: Detects & Aligns Face (face-api.js)
    Browser->>NodeAPI: POST /api/biometrics/face/enroll (Image/Embedding)
    NodeAPI->>AIService: POST /extract-embedding (Image buffer)
    AIService->>AIService: Compute 512d Vector (InsightFace / ONNX)
    AIService-->>NodeAPI: Return 512d Float Array
    NodeAPI->>NodeAPI: Encrypt Template (AES-256-GCM)
    NodeAPI->>Postgres: INSERT INTO biometric_face (user_id, embedding)
    Postgres-->>NodeAPI: Success
    NodeAPI-->>Browser: Biometric Profile Enrolled
```

### Real-Time WebSocket Session Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor Faculty
    participant Socket as Socket.io Server
    actor Student

    Faculty->>Socket: emit("session:create", { courseId, duration: 15m })
    Socket->>Faculty: emit("session:started", { sessionId, code, expiresAt })
    Socket->>Student: broadcast("session:started", { courseId, code })
    
    Student->>Socket: emit("attendance:marked", { sessionId, studentId, location })
    Socket->>Faculty: emit("attendance:updated", { studentId, status: "PRESENT" })
```

---

## 🛠️ Complete Tech Stack Matrix

| Layer | Technology / Framework | Version | Key Packages / Libraries | Role & Responsibility |
|---|---|---|---|---|
| **Frontend UI** | React | `19.1.1` | `react-router-dom` (v7), `axios` | Single-Page Application user interface |
| **Frontend Bundler** | Vite | `5.4.21` | `@vitejs/plugin-react`, `terser` | High-speed HMR build environment |
| **Edge Biometrics** | face-api.js | `0.22.2` | `@vladmandic/face-api` | Client-side facial landmark detection |
| **WebAuthn Client** | SimpleWebAuthn | `13.2.2` | `@simplewebauthn/browser` | Passwordless FIDO2 credential creation/verification |
| **Real-Time Client** | Socket.io Client | `4.7.5` | `socket.io-client` | Bi-directional WebSocket communication |
| **Backend Runtime** | Node.js | `22.x LTS` | `express` (`5.1.0`), `dotenv` | Primary REST API & Application Server |
| **AI Microservice** | Python / FastAPI | `3.10+` | `insightface`, `onnxruntime`, `opencv` | Deep learning 512d face vector extraction |
| **Primary Database** | PostgreSQL | `14+` | `pgvector` (`0.2.1` / `0.4.1`), `pg` | Relational storage & vector similarity search |
| **WebAuthn Server** | SimpleWebAuthn | `9.0.3` | `@simplewebauthn/server` | FIDO2 challenge & attestation validation |
| **Security & Crypto** | Node Crypto / Helmet | `8.1.0` | `bcrypt` (`6.0`), `jsonwebtoken` (`9.0`) | AES-256-GCM encryption, JWT RBAC, CSP headers |
| **Logging & Metrics**| Winston / Prometheus | `3.19` / `15.1`| `pino`, `prom-client`, `@sentry/node` | Structured JSON logs & HTTP metric collection |
| **DevOps & Testing** | Docker / Jest / k6 | `22-bookworm`| `supertest`, `husky`, `lint-staged` | Container orchestration, unit & load testing |

---

## 📁 Repository Directory Layout

```
InClass/
├── frontend/                           # React 19 + Vite Frontend Application
│   ├── src/
│   │   ├── components/                 # UI Components (Modals, Roster, Camera, Cards)
│   │   ├── pages/                      # Page Views (Login, Student, Faculty, Admin)
│   │   ├── hooks/                      # Custom Hooks (useAuth, useStudentSocket, useFacultySocket)
│   │   ├── services/                   # API Adapters & Axios Client (apiConfig.js)
│   │   ├── utils/                      # Helper Functions & Formatting
│   │   ├── contexts/                   # React State Contexts
│   │   ├── styles/                     # CSS Modules, Tokens & Global Stylesheet
│   │   └── App.jsx                     # Application Entry & Client Router
│   ├── public/                         # Static Assets & face-api.js Models
│   ├── index.html                      # HTML5 Template
│   ├── vite.config.js                  # Vite Production & Development Configuration
│   └── package.json
│
├── backend/                            # Express.js REST API & Backend Services
│   ├── routes/                         # Route Controllers
│   │   ├── auth.js                     # Login, Register, Profile, Email verification
│   │   ├── faculty.js                  # Course creation, timetables, live session control
│   │   ├── attendance.js               # Check-in processing, manual overrides, student history
│   │   ├── biometrics.js               # Face vector enrollment & WebAuthn endpoints
│   │   ├── faceRecognition.js          # Face matching proxy controller
│   │   ├── admin.js                    # Passphrase-gated administrative APIs
│   │   └── reports.js                  # Analytics & report generation
│   ├── middleware/                     # Express Middleware
│   │   ├── auth.js                     # JWT verification & RBAC authorization
│   │   ├── errorHandler.js             # Centralized operational error handler
│   │   ├── rateLimiter.js              # Rate limiting & DDoS protection
│   │   └── upload.js                   # Multer file upload handler
│   ├── services/                       # Core Business Logic
│   │   ├── facenet.js                  # Face feature processing
│   │   ├── faceMatcher.js              # Database vector distance solver
│   │   └── webauthn.js                 # WebAuthn options generator
│   ├── utils/                          # Server Utilities
│   │   ├── logger.js                   # Winston & Pino logger initialization
│   │   ├── crypto.js                   # AES-256-GCM encryption/decryption
│   │   └── metrics.js                  # Prometheus default metric registry
│   ├── scripts/                        # Administrative CLI Utilities
│   │   ├── createAdmin.js              # CLI tool to create super-admin accounts
│   │   ├── listAdmins.js               # CLI tool to list active admins
│   │   └── deleteAdmin.js              # CLI tool to revoke admin access
│   ├── ai_service/                     # Python FastAPI Face Recognition Microservice
│   │   ├── app/                        # FastAPI main application & routers
│   │   │   ├── main.py                 # FastAPI app entrypoint & endpoints
│   │   │   └── engine.py               # InsightFace modelloader & vector processor
│   │   ├── requirements.txt            # Python pip dependencies
│   │   └── README.md                   # Microservice documentation
│   ├── schema.sql                      # Primary PostgreSQL relational & vector schema
│   ├── app.js                          # Express application initialization
│   ├── server.js                       # HTTP server entrypoint
│   ├── socket.js                       # Socket.io real-time event router
│   ├── db.js                           # PostgreSQL connection pool configuration
│   ├── Dockerfile                      # Production Docker container definition
│   └── package.json
│
├── scripts/                            # Root Automation & Utility Scripts
│   └── generate-audit-excel.js         # Excel compliance audit exporter
│
├── smoke-test.js                       # End-to-End API Smoke Test Automation Suite
├── docker-compose.yml                  # Multi-container stack (Backend, Postgres, AI Service)
├── api-spec.md                         # Complete REST API & Socket Event Reference
├── PROJECT_DOCUMENTATION.md            # In-depth architectural technical specification
├── fly.toml                            # Fly.io cloud deployment specification
├── render.yaml                         # Render infrastructure-as-code specification
└── README.md                           # Master repository README (this file)
```

---

## ⚙️ Prerequisites & Infrastructure

Before deploying or developing InClass, verify that your environment satisfies the following dependencies:

| Tool / Service | Required Version | Purpose |
|---|---|---|
| **Node.js** | `v20.x` or `v22.x LTS` | Backend API runtime & Frontend build engine |
| **npm** | `v10.x` or higher | Node package management |
| **Python** | `v3.10` – `v3.12` | AI Face Microservice runtime environment |
| **PostgreSQL** | `v14.0` or higher | Primary database host |
| **pgvector Extension**| `v0.2.1` or higher | PostgreSQL extension for 512d vector search |
| **Docker & Docker Compose**| `v24+` *(Optional)* | Containerized single-command execution |

---

## 🚀 Quick Start Guide

### 🐳 Option A: Containerized Execution (Recommended)

To spin up the complete production-grade stack (PostgreSQL + pgvector, Python AI Microservice, Node Backend, and React Frontend) with a single command:

```bash
# Clone repository
git clone https://github.com/your-org/inclass.git
cd InClass

# Launch full stack using Docker Compose
docker-compose up --build -d
```
The application will be accessible at:
- 🌐 **Frontend SPA**: `http://localhost:5173`
- ⚙️ **Backend REST API**: `http://localhost:4000`
- 🧠 **AI Face Service**: `http://localhost:8000`

---

### 🛠️ Option B: Manual Step-by-Step Installation

#### Step 1: Database Setup & Vector Extension

1. Create a PostgreSQL database named `inclass`:
   ```bash
   createdb -U postgres inclass
   ```
2. Enable the `vector` extension and execute the database schema:
   ```bash
   psql -U postgres -d inclass -c "CREATE EXTENSION IF NOT EXISTS vector;"
   psql -U postgres -d inclass -f InClass/backend/schema.sql
   ```

---

#### Step 2: AI Face Microservice Setup

Navigate to the `ai_service` directory, initialize a Python virtual environment, and run the FastAPI server:

```bash
# Navigate to AI Service directory
cd InClass/backend/ai_service

# Create virtual environment
python -m venv .venv

# Activate virtual environment
# On Windows (PowerShell):
.venv\Scripts\Activate.ps1
# On Linux/macOS:
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start FastAPI server on port 8000
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
*Verification*: Open `http://127.0.0.1:8000/docs` to view the interactive FastAPI Swagger UI.

---

#### Step 3: Backend REST Server Setup

Navigate to the `backend` directory, install node dependencies, configure environment variables, and launch the server:

```bash
cd InClass/backend

# Install dependencies
npm install

# Create environment configuration
cp .env.example .env
```

Configure your `.env` settings:
```env
PORT=4000
NODE_ENV=development
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/inclass
JWT_SECRET=super_secret_jwt_key_min_32_characters_long!
BIOMETRIC_ENCRYPTION_KEY=32_byte_aes_encryption_key_sec!
FRONTEND_URL=http://localhost:5173
AI_FACE_SERVICE_URL=http://127.0.0.1:8000
ADMIN_GATEWAY_PASSPHRASE=SecretPassphrase123!
```

Create an administrative account and start the server:
```bash
# Create initial admin account via CLI
npm run create-admin

# Start development server with hot-reload
npm run server
```
*Verification*: Visit `http://localhost:4000/health` to verify server & database connectivity.

---

#### Step 4: Frontend Application Setup

Navigate to the `frontend` directory, install dependencies, and launch Vite:

```bash
cd InClass/frontend

# Install dependencies
npm install

# Create environment file
cp ENV.example .env

# Start Vite development server
npm run dev
```
Open your browser at `http://localhost:5173` to interact with InClass!

---

## 🔑 Environment Configuration Reference

### Backend (`InClass/backend/.env`)

| Variable | Type | Description | Default / Example | Required |
|---|---|---|---|---|
| `PORT` | `number` | Port for Express HTTP & WebSocket server | `4000` | Yes |
| `NODE_ENV` | `string` | Environment mode (`development` \| `production`) | `development` | Yes |
| `DATABASE_URL` | `string` | PostgreSQL connection string with credentials | `postgresql://postgres:pass@localhost:5432/inclass` | Yes |
| `JWT_SECRET` | `string` | Cryptographic secret for signing JWT tokens | `min_32_char_secret_key...` | Yes |
| `BIOMETRIC_ENCRYPTION_KEY` | `string` | 32-byte secret key for AES-256 biometric encryption | `32_byte_secret_key_string...` | Yes |
| `FRONTEND_URL` | `string` | Allowed CORS origin for frontend requests | `http://localhost:5173` | Yes |
| `AI_FACE_SERVICE_URL` | `string` | Internal HTTP URL for Python FastAPI AI service | `http://127.0.0.1:8000` | Yes |
| `ADMIN_GATEWAY_PASSPHRASE` | `string` | Secret access passphrase for `/inclass/admin` route | `SecretPassphrase123!` | Yes |
| `SMTP_HOST` | `string` | Host address for outgoing SMTP notifications | `smtp.gmail.com` | Optional |
| `SENTRY_DSN` | `string` | Sentry Error Monitoring Data Source Name | `https://xxxx@sentry.io/123` | Optional |

### Frontend (`InClass/frontend/.env`)

| Variable | Type | Description | Default |
|---|---|---|---|
| `VITE_API_BASE_URL` | `string` | Base URL for REST API endpoints | `http://localhost:4000/api` |
| `VITE_SOCKET_URL` | `string` | Backend URL for WebSocket connections | `http://localhost:4000` |
| `VITE_ADMIN_BASE_URL` | `string` | Backend host for admin gateway calls | `http://localhost:4000` |

---

## 🔒 Biometric & Security Architecture

### Biometric Template Cryptography (AES-256-GCM)
Raw biometric features are never stored as plain text vectors. Every 512-dimensional embedding extracted by InsightFace is encrypted using **AES-256-GCM** (Galois/Counter Mode) prior to database insertion, protecting user privacy against database leaks:

$$\text{Ciphertext} = \text{AES-256-GCM}_{\text{Key}}(\text{Embedding Vector}, \text{IV})$$

### Vector Similarity Search (`pgvector`)
Facial identification utilizes high-performance vector index matching inside PostgreSQL:

```sql
-- Find nearest matching facial embedding within threshold distance
SELECT user_id, 
       embedding <=> $1 AS distance 
FROM biometric_face 
WHERE (embedding <=> $1) <= 0.60
ORDER BY distance ASC 
LIMIT 1;
```

### Multi-Tier Admin Security Gatekeeper
Access to administrative control centers (`/inclass/admin`) is fortified by a dual-gate security check:
1. **Passphrase Gateway**: Validation against `ADMIN_GATEWAY_PASSPHRASE`.
2. **Role-Based JWT Authorization**: Strict verification that the authenticated token contains `role: "admin"`.

---

## 📡 API & Real-Time Events

### Primary REST Endpoints

| Category | Method | Endpoint Path | Description | Authorization |
|---|---|---|---|---|
| **Auth** | `POST` | `/api/auth/login` | Authenticate user & receive JWT token | Public |
| **Auth** | `POST` | `/api/auth/register` | Register new student/faculty profile | Public |
| **Auth** | `GET` | `/api/auth/profile` | Retrieve current authenticated user profile | Bearer JWT |
| **Faculty** | `GET` | `/api/faculty/my-courses` | List courses taught by faculty | Faculty JWT |
| **Faculty** | `POST` | `/api/faculty/start-session` | Create new timed attendance session | Faculty JWT |
| **Attendance**| `POST` | `/api/attendance/mark` | Mark student attendance (Face/WebAuthn/GPS)| Student JWT |
| **Attendance**| `GET` | `/api/attendance/my-attendance`| Get student attendance statistics & history | Student JWT |
| **Biometrics**| `POST` | `/api/biometrics/face/enroll` | Enroll 512d face vector embedding | Bearer JWT |
| **Biometrics**| `POST` | `/api/biometrics/webauthn/register-options` | Generate FIDO2 registration challenge | Bearer JWT |
| **Admin** | `GET` | `/api/admin/users` | Retrieve & search institutional user roster | Admin JWT |
| **Health** | `GET` | `/api/health` | Comprehensive API & PostgreSQL health check | Public |
| **Health** | `GET` | `/api/face/health` | FastAPI AI Face Microservice status | Public |

### Socket.io Real-Time Channel Matrix

| Event Name | Direction | Data Payload | Function |
|---|---|---|---|
| `session:started` | Server ➔ Student | `{ sessionId, courseId, code, expiresAt }` | Notify enrolled students of active class session |
| `attendance:marked`| Student ➔ Server | `{ sessionId, studentId, timestamp }` | Transmit live student check-in event |
| `attendance:updated`| Server ➔ Faculty | `{ studentId, status, manualOverride }` | Stream live check-in to faculty roster |
| `registration:created`| Server ➔ Admin | `{ userId, email, role }` | Alert admin of new account registrations |

---

## 🧪 Testing & Quality Assurance

### Automated End-to-End API Smoke Test
InClass features an automated E2E smoke test suite that verifies API connectivity, PostgreSQL query execution, and core user flows:

```bash
# Execute smoke tests from root directory
cd InClass
node smoke-test.js

# Execute against custom target server
API_BASE_URL=https://api.yourdomain.com/api node smoke-test.js
```
*Results are automatically outputted to `smoke-test-report.json`.*

### Unit & Integration Testing (Jest)
```bash
cd InClass/backend
npm test
```

### Concurrency & Load Testing (k6)
Simulate realistic classroom attendance spikes (e.g., 500 concurrent student check-ins):
```bash
cd InClass/backend
npm run load:test
```

---

## 🚀 Deployment & Production Hardening

### Cloud Platform Configurations
- ✈️ **Fly.io**: Pre-configured [`fly.toml`](InClass/fly.toml) for containerized edge deployment.
- 🚀 **Render**: Infrastructure-as-code specification provided in [`render.yaml`](InClass/render.yaml).
- 🪟 **IISNode / Windows Server**: Native IIS hosting configurations provided in [`web.config`](InClass/backend/web.config) and [`iisnode.yml`](InClass/backend/iisnode.yml).

### Production Hardening Checklist
- [x] Rotate `JWT_SECRET` and `BIOMETRIC_ENCRYPTION_KEY` to secure 64-character random strings.
- [x] Configure strict SSL/TLS certificates on PostgreSQL connections (`PGSSLMODE=require`).
- [x] Enforce origin restriction in `FRONTEND_URL` to disable wildcard CORS.
- [x] Verify `NODE_ENV=production`.
- [x] Enforce HTTPS to enable browser `WebAuthn` and camera media device APIs.

---

## 🛠️ Troubleshooting & FAQs

<details>
<summary><b>1. Error: extension "vector" is not available in PostgreSQL</b></summary>
<br>
<b>Cause:</b> PostgreSQL lacks the <code>pgvector</code> extension.<br>
<b>Solution:</b> Install <code>pgvector</code> on your database host. On Linux: <code>sudo apt-get install postgresql-14-pgvector</code>. On Docker: use the <code>ankane/pgvector:latest</code> image.
</details>

<details>
<summary><b>2. AI Face Microservice connection timeout (ECONNREFUSED)</b></summary>
<br>
<b>Cause:</b> Backend cannot reach Python FastAPI at <code>AI_FACE_SERVICE_URL</code>.<br>
<b>Solution:</b> Verify Uvicorn server is active: <code>uvicorn app.main:app --port 8000</code> and check <code>GET http://127.0.0.1:8000/health</code>.
</details>

<details>
<summary><b>3. WebAuthn or Camera API fail in browser</b></summary>
<br>
<b>Cause:</b> WebAuthn and <code>navigator.mediaDevices.getUserMedia</code> require a secure origin (<code>https://</code> or <code>localhost</code>).<br>
<b>Solution:</b> Ensure local testing uses <code>http://localhost:5173</code> or configure valid SSL certificates in production.
</details>

<details>
<summary><b>4. Face verification match returns distance > 0.60</b></summary>
<br>
<b>Cause:</b> Poor lighting or camera angle during enrollment.<br>
<b>Solution:</b> Re-enroll student photo under balanced lighting conditions ensuring full frontal face alignment.
</details>

---

## 📜 License & Acknowledgments

- **License**: Distributed under the [ISC License](LICENSE).
- **Special Thanks & Open Source Attributions**:
  - [InsightFace](https://github.com/deepinsight/insightface) for state-of-the-art deep facial recognition models.
  - [pgvector](https://github.com/pgvector/pgvector) for PostgreSQL vector similarity search.
  - [SimpleWebAuthn](https://simplewebauthn.dev/) for FIDO2 WebAuthn authentication standards.
  - [face-api.js](https://github.com/justadudewhohacks/face-api.js) for browser-based face detection.

---

<div align="center">

**Built with ❤️ for educational excellence and academic integrity.**

</div>
