# 🎓 InClass — Enterprise AI & Biometric Attendance Management System

<div align="center">

```
    ____     ________                   
   /  _/___ / ____/ /___ ________ _____ 
   / // __ \/ /   / / __ `/ ___/ ___/ 
 _/ // / / / /___/ / /_/ (__  |__  )  
/___/_/ /_/\____/_/\__,_/____/____/   
                                      
```

**Next-Generation Multi-Modal Biometric & Real-Time Attendance Management Platform for Educational Institutions**

[![AWS](https://img.shields.io/badge/AWS-Backend_%26_AI-FF9900?style=for-the-badge&logo=amazon-aws&logoColor=white)](https://aws.amazon.com/)
[![Hostinger](https://img.shields.io/badge/Hostinger-Frontend_SPA-673DE6?style=for-the-badge&logo=hostinger&logoColor=white)](https://www.hostinger.com/)
[![Node.js](https://img.shields.io/badge/Node.js-v22.x-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-v19.0-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-v5.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Express](https://img.shields.io/badge/Express-v5.1-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![FastAPI](https://img.shields.io/badge/FastAPI-InsightFace-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![WebAuthn](https://img.shields.io/badge/WebAuthn-FIDO2-4285F4?style=for-the-badge&logo=fido&logoColor=white)](https://webauthn.io/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)

[Architecture](#-architecture--system-design) • [Key Features](#-key-features) • [Quick Start](#-quick-start-guide) • [API Specification](#-api--real-time-events) • [Security](#-biometric--security-architecture) • [Troubleshooting](#-troubleshooting--faqs)

---

</div>

## 🌟 Executive Overview

Traditional attendance management in universities and higher education is plagued by manual roll calls, time waste, proxy attendance, and unverified paper registers. **InClass** is an enterprise-grade, full-stack platform designed to revolutionize institutional attendance tracking.

By fusing **dual-engine deep learning face recognition** (Client Edge Detection + Server InsightFace Embeddings), **FIDO2 / WebAuthn platform biometrics** (Touch ID, Face ID, Windows Hello), **GPS geofencing**, and **real-time Socket.io WebSockets**, InClass guarantees tamper-proof attendance verification within seconds.

> **Mission**: Provide an effortless, millisecond-latency, zero-fraud attendance experience for students and faculty while equipping institution administrators with compliance reporting and granular governance.

---

## ⚡ Hybrid Dual-Engine Face Recognition Architecture

InClass utilizes a **two-tier hybrid biometric model** combining **Client-Side Edge Detection** with **Server-Side Deep Feature Extraction**:

```
+-------------------------------------------------------------------+
| 🌐 CLIENT-SIDE (Hostinger Web Host / Browser)                     |
|                                                                   |
|  [ User Webcam ] ---> [ face-api.js Edge Detection ]             |
|                            | Real-Time Bounding Box               |
|                            | Face Alignment & Quality Filter       |
|                            v                                      |
|                 [ Cropped Face Image Buffer ]                     |
+------------------------------|------------------------------------+
                               | HTTPS REST API Payload
                               v
+-------------------------------------------------------------------+
| ☁️ SERVER-SIDE (AWS Cloud Infrastructure)                          |
|                                                                   |
|  [ Express API Gateway ] ---> [ Python FastAPI Microservice ]     |
|                                    |                              |
|                                    v                              |
|                         [ InsightFace + ONNX Runtime ]            |
|                                    | Extract 512d Vector          |
|                                    v                              |
|                         [ PostgreSQL pgvector ]                   |
|                            <=> Cosine Distance Query              |
+-------------------------------------------------------------------+
```

### Why BOTH `face-api.js` AND `InsightFace + ONNX` are used:

1. **Client-Side (`face-api.js` on Hostinger)**:
   - Runs lightweight JavaScript face detection directly inside the student's web browser.
   - Provides instant visual feedback (green bounding box overlay, alignment guides) on the video feed.
   - Prevents sending empty, blurry, or non-face images over the network to AWS, saving server bandwidth and cloud compute costs.

2. **Server-Side (`InsightFace` + `ONNXRuntime` on AWS)**:
   - Receives the aligned face crop on your AWS backend server.
   - Runs high-accuracy **InsightFace ResNet/ArcFace ONNX models** to extract a **512-dimensional deep facial vector embedding**.
   - Queries **PostgreSQL `pgvector`** for cosine similarity distance (`<=> <= 0.60`), ensuring military-grade biometric identification and zero false positives.

---

## ✨ Key Features & Highlights

### 🧠 Dual-Engine AI Face Recognition Pipeline
* **Client Edge Pre-processing**: Instant face detection and quality validation powered by `face-api.js` (`@vladmandic/face-api`) inside the user browser.
* **Server AI Microservice**: High-accuracy **InsightFace** & **ONNXRuntime** Python FastAPI engine on AWS extracting **512-dimensional facial vector embeddings**.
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

### Cloud Infrastructure & Deployment Topology

```mermaid
graph TD
    subgraph Client Layer (Hostinger Web Host)
        A[React 19 + Vite Frontend SPA]
        A1[Client-Side face-api.js Edge Detector]
        A2[WebAuthn Browser API]
    end

    subgraph Backend & AI Layer (AWS Cloud)
        B[Express.js 5.1 REST API Gateway]
        C[Socket.io Real-Time Event Server]
        D[Python FastAPI AI Microservice]
        D1[InsightFace + ONNX Runtime Engine]
    end

    subgraph Database Layer (AWS RDS / PostgreSQL)
        E[(PostgreSQL 14+ Database)]
        E1[pgvector 512d Indexing]
    end

    A -->|HTTPS REST API| B
    A -->|WSS WebSockets| C
    A1 -->|Crop Payload| A
    A2 -->|FIDO2 Signature| A

    B -->|Internal Proxy| D
    D --> D1
    D -->|Cosine Distance Search| E
    B -->|pg Connection Pool| E
```

---

## 🛠️ Complete Tech Stack Matrix

| Layer | Technology / Framework | Hosting Environment | Key Packages / Libraries | Role & Responsibility |
|---|---|---|---|---|
| **Frontend UI** | React 19 / Vite 5 | **Hostinger** | `react-router-dom` (v7), `axios` | Single-Page Application user interface |
| **Edge Biometrics** | face-api.js | **Hostinger (Browser)** | `@vladmandic/face-api` | Client-side face detection & bounding box crop |
| **WebAuthn Client** | SimpleWebAuthn | **Hostinger (Browser)** | `@simplewebauthn/browser` | Passwordless FIDO2 credential validation |
| **Backend REST API**| Node.js 22 / Express 5 | **AWS (EC2 / ECS)** | `express`, `jsonwebtoken`, `bcrypt`, `helmet` | Primary REST API Gateway & Authentication |
| **AI Microservice** | Python / FastAPI | **AWS (EC2 / App Runner)**| `insightface`, `onnxruntime`, `opencv-python` | Deep learning 512d face vector extraction |
| **Primary Database** | PostgreSQL 14+ | **AWS (RDS / EC2)** | `pgvector` (`0.4.1`), `pg` | Relational storage & 512d vector search |
| **Real-Time Engine** | Socket.io | **AWS (EC2 / ECS)** | `socket.io` | Bi-directional WebSocket event streaming |

---

## 📁 Repository Directory Layout

```
InClass/
├── frontend/                           # React 19 + Vite Frontend SPA (Hostinger Host)
│   ├── src/
│   │   ├── components/                 # UI Components & Camera Bounding Box Overlay
│   │   ├── pages/                      # Page Views (Login, Student, Faculty, Admin)
│   │   ├── hooks/                      # Custom Hooks (useAuth, useStudentSocket, useFacultySocket)
│   │   ├── services/                   # API Adapters & Axios Client (apiConfig.js)
│   │   ├── utils/                      # Helper Functions & Formatting
│   │   └── App.jsx                     # Application Entry & Client Router
│   ├── public/                         # Static Assets & face-api.js Model Weights
│   ├── vite.config.js                  # Vite Production Bundler Configuration
│   └── package.json
│
├── backend/                            # Express.js REST API & AI Microservice (AWS Host)
│   ├── routes/                         # Route Controllers (Auth, Faculty, Attendance, Biometrics, Admin)
│   ├── middleware/                     # JWT Auth, Rate Limiting, File Uploads, Error Handling
│   ├── services/                       # FaceNet, FaceMatcher, WebAuthn Services
│   ├── utils/                          # Winston Logger, AES-256 Crypto, Prometheus Metrics
│   ├── ai_service/                     # Python FastAPI AI Microservice (AWS Host)
│   │   ├── app/                        # FastAPI main application & InsightFace ONNX engine
│   │   ├── requirements.txt            # Python pip dependencies (insightface, onnxruntime, fastapi)
│   │   └── README.md
│   ├── schema.sql                      # Primary PostgreSQL relational & pgvector schema
│   ├── app.js                          # Express application setup
│   ├── server.js                       # HTTP server entrypoint
│   ├── Dockerfile                      # Production Docker container definition
│   └── package.json
│
├── scripts/                            # Root Automation & Utility Scripts
│   └── generate-audit-excel.js         # Excel compliance audit exporter
│
├── smoke-test.js                       # End-to-End API Smoke Test Suite
├── docker-compose.yml                  # Multi-container stack (Backend, Postgres, AI Service)
└── README.md                           # Master repository README (this file)
```

---

## ⚙️ Prerequisites & Infrastructure

Before deploying or developing InClass, verify that your environment satisfies the following dependencies:

| Tool / Service | Required Version | Target Host | Purpose |
|---|---|---|---|
| **Hostinger Web Hosting** | Node/Static SPA Host | Frontend | Hosts React 19 bundle & face-api models |
| **AWS EC2 / ECS / RDS** | Linux / Docker | Backend & DB | Hosts Express API, FastAPI AI Service & PostgreSQL |
| **Node.js** | `v20.x` or `v22.x LTS` | AWS / Local | Backend API runtime & Frontend build engine |
| **Python** | `v3.10` – `v3.12` | AWS / Local | AI Face Microservice runtime environment |
| **PostgreSQL** | `v14.0` or higher | AWS RDS / Local | Primary database host |
| **pgvector Extension**| `v0.2.1` or higher | AWS RDS / Local | PostgreSQL extension for 512d vector search |

---

## 🚀 Deployment Guide

### 🌐 1. Deploy Frontend to Hostinger
1. Build the production React SPA bundle:
   ```bash
   cd InClass/frontend
   npm run build
   ```
2. Upload the contents of `frontend/dist` directory to your Hostinger `public_html` web root.
3. Configure `.env` in Hostinger or build environment:
   ```env
   VITE_API_BASE_URL=https://api.your-aws-domain.com/api
   VITE_SOCKET_URL=https://api.your-aws-domain.com
   ```

---

### ☁️ 2. Deploy Backend & AI Service to AWS
1. Deploy PostgreSQL with `pgvector` on AWS RDS or EC2.
2. Launch the FastAPI AI microservice on AWS EC2/ECS/App Runner:
   ```bash
   cd InClass/backend/ai_service
   pip install -r requirements.txt
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
3. Launch the Node.js Express server on AWS EC2/ECS:
   ```bash
   cd InClass/backend
   npm install
   npm start
   ```

---

## 🔑 Environment Configuration Reference

### AWS Backend (`InClass/backend/.env`)

| Variable | Type | Description | Default / Example | Required |
|---|---|---|---|---|
| `PORT` | `number` | Port for Express HTTP & WebSocket server | `4000` | Yes |
| `NODE_ENV` | `string` | Environment mode (`development` \| `production`) | `production` | Yes |
| `DATABASE_URL` | `string` | AWS RDS PostgreSQL connection URI | `postgresql://postgres:pass@aws-rds:5432/inclass` | Yes |
| `JWT_SECRET` | `string` | Cryptographic secret for signing JWT tokens | `min_32_char_secret_key...` | Yes |
| `BIOMETRIC_ENCRYPTION_KEY` | `string` | 32-byte secret key for AES-256 biometric encryption | `32_byte_secret_key_string...` | Yes |
| `FRONTEND_URL` | `string` | Hostinger domain allowed for CORS | `https://your-hostinger-domain.com` | Yes |
| `AI_FACE_SERVICE_URL` | `string` | Internal HTTP URL for Python FastAPI AI service on AWS | `http://127.0.0.1:8000` | Yes |

---

## 🔒 Biometric Security & Vector Matching

### 1. Biometric Template Cryptography (AES-256-GCM)
Raw 512d face vectors extracted by InsightFace on AWS are encrypted using **AES-256-GCM** prior to database insertion:

$$\text{Ciphertext} = \text{AES-256-GCM}_{\text{Key}}(\text{512d Vector}, \text{IV})$$

### 2. Vector Distance Query (`pgvector`)
Facial identification performs sub-millisecond vector indexing in PostgreSQL:

```sql
SELECT user_id, 
       embedding <=> $1 AS distance 
FROM biometric_face 
WHERE (embedding <=> $1) <= 0.60
ORDER BY distance ASC 
LIMIT 1;
```

---

## 📜 License & Acknowledgments

- **License**: Distributed under the [ISC License](LICENSE).
- **Special Thanks & Open Source Attributions**:
  - [InsightFace](https://github.com/deepinsight/insightface) for state-of-the-art deep facial recognition models on AWS.
  - [ONNXRuntime](https://onnxruntime.ai/) for high-performance deep learning model execution.
  - [pgvector](https://github.com/pgvector/pgvector) for PostgreSQL vector similarity search.
  - [SimpleWebAuthn](https://simplewebauthn.dev/) for FIDO2 WebAuthn authentication standards.
  - [face-api.js](https://github.com/justadudewhohacks/face-api.js) for browser-based face detection on Hostinger.

---

<div align="center">

**Built with ❤️ for educational excellence and academic integrity.**

</div>
