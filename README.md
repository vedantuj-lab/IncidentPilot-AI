# 🚨 IncidentPilot AI — Autonomous AI Incident Commander & Resolution Platform

> **Find the cause. Reproduce the failure. Verify the recovery.**  
> An enterprise-grade AI-powered software incident investigation, failure reproduction, and recovery-verification platform.

---

## 📌 Executive Overview

**IncidentPilot AI** operates as an **Autonomous AI Incident Commander**. Designed for modern cloud-native systems, it bridges the gap between telemetry alerts and incident resolution by automatically analyzing logs, metrics, traces, and deployment history, formulating root-cause hypotheses backed strictly by telemetry evidence, executing failure reproductions in isolated sandboxes, generating minimal-risk remediation patches, and verifying full recovery before resolution.

```
       +--------------------+      +-----------------------+      +-----------------------+
       | Telemetry Alerts   | ---> | AI Telemetry Engine   | ---> | Root-Cause Hypothesis |
       | Logs/Metrics/Traces|      | (Gemini 4 Hydrogen)   |      | Distinguishes Fact    |
       +--------------------+      +-----------------------+      +-----------------------+
                                                                             |
       +--------------------+      +-----------------------+                 v
       | Recovery Verified  | <--- | Remediation Patch     | <--- +-----------------------+
       | SLO Restored       |      | Code/Config Diffs     |      | Sandbox Reproduction  |
       +--------------------+      +-----------------------+      | Failure Simulation    |
                                                                  +-----------------------+
```

---

## ✨ Key Features & Capabilities

### 🔍 1. Telemetry-Driven Root Cause Analysis
* **Evidence-Based Diagnosis:** Uses live Gemini AI (`@google/genai`) or deterministic sample simulation to analyze multi-modal telemetry.
* **Fact vs. Hypothesis Enforcement:** Strictly distinguishes observed telemetry facts from assumptions. Never hallucinates non-existent logs or trace spans.
* **Correlation vs. Causation Guard:** Explains timing correlations (e.g., recent deployments before an outage) without falsely declaring them as automatic proof of causation.
* **Inconclusive Telemetry Handling:** Explicitly returns `inconclusive_insufficient_evidence` when monitoring data is incomplete.

### 🧪 2. Isolated Failure Reproduction Sandbox
* **Controlled Scenario Execution:** Runs controlled reproductions in isolated sandbox environments (`sandboxRunner.ts`).
* **Scenario Simulations:** Simulates DB connection pool exhaustion (INC-104), API Gateway upstream timeouts (INC-008), and V8 memory leak soak tests (INC-003).
* **Live Sandbox Output:** Captures real-time stdout/stderr, metric snapshots, latency distribution, and pass/fail assertion checks.

### 🛠️ 3. Safe Remediation Proposal Architect
* **Targeted Patch Generation:** Proposes minimal-risk patches spanning code corrections, configuration updates, and resource pool adjustments.
* **Side-by-Side Diffs:** Displays exact file paths, original vs. proposed code diffs, expected SLO impacts, risk level ratings, and potential side-effects.
* **Human-in-the-Loop Approval:** Enforces approval workflows for manager and administrator roles before applying patches to production.

### 🧪 4. Multi-Stage Recovery Verification Engine
* **Automated SLO Verification:** Executes post-remediation verification suites to ensure SLO compliance and zero regression.
* **Terminal Status Enforcement:** Prevents marking an incident as `resolved_and_verified` until automated verification tests pass cleanly.

### 🔒 5. Enterprise RBAC & Security Specification
* **Role-Based Access Control:** Granular portals tailored for **Engineers**, **Engineering Managers**, and **Platform Admins / DevOps**.
* **Phase 0 Security Spec:** Complete defense against 12 dirty dozen adversarial attack vectors (self-role escalation, unverified admin email spoofing, PII leakage, ID/type poisoning, audit log tampering).
* **Master Gate Membership:** All project sub-resources are secured via strict `/projects/{projectId}/members/{uid}` validation in Firestore security rules.

---

## 🏛️ Role-Based Portals

| Portal | Target User | Key Capabilities |
| :--- | :--- | :--- |
| **🛠️ Engineer Portal** | SREs, DevOps, Software Engineers | Deep telemetry investigation (metrics, logs, traces), failure reproduction execution, hypothesis validation, side-by-side patch diff review, verification test suite. |
| **📊 Engineering Manager Portal** | Managers, Tech Leads, Incident Commanders | Executive war room overview, real-time MTTR/MTTD metrics, SLA/SLO breach tracking, incident financial cost impact, service health matrix, remediation patch approvals. |
| **⚙️ Platform Admin Portal** | Infrastructure & Platform Engineers | System topology map, cloud telemetry integrations (Prometheus, OpenTelemetry, GitHub, Docker), user & role directory, security audit logs, AI model status. |

---

## 🛠️ Tech Stack & Architecture

### **Frontend**
* **Framework:** React 19 + TypeScript + Vite 8
* **Styling:** Tailwind CSS v4 + Motion (Framer Motion animations)
* **Icons:** Lucide React

### **Backend & API**
* **Runtime:** Node.js (ESM) + Express 4 API Server
* **Runner:** `tsx` (TypeScript Execute)
* **API Architecture:** RESTful JSON endpoints with modular router architecture (`authRoutes`, `coreRoutes`, `workflowRoutes`)

### **AI Core & Simulation**
* **Primary AI Engine:** `@google/genai` with `gemini-4-hydrogen`
* **Fallback Engine:** Built-in Sample Simulation Engine for zero-credential scenarios (INC-104, INC-008, INC-003)

### **Security & Storage**
* **Database Rules:** Firebase / Firestore Security Rules (`firestore.rules`) + Security Spec (`security_spec.md`)
* **Persistence:** JSON-backed persistence store (`server/store/persistence.ts`) with atomic transactions
* **Authentication:** JWT Token Auth + Password Hashing + Role Authorization Middleware

### **Testing**
* **Runner:** Vitest
* **Coverage:** API integration tests, security rule invariants, RBAC privilege checks, workflow state machine

---

## 🚀 Quickstart Guide

### Prerequisites
* **Node.js** >= 18.0.0
* **npm** or **bun**

### 1. Installation
Clone the repository and install dependencies:
```bash
git clone https://github.com/vedantuj-lab/IncidentPilot-AI.git
cd IncidentPilot-AI
npm install
```

### 2. Environment Setup
Copy the sample environment file:
```bash
cp .env.example .env
```
Configure your `.env` variables:
```env
# Required for live AI Root-Cause Analysis (Gemini)
GEMINI_API_KEY="your_gemini_api_key_here"

# Application URL
APP_URL="http://localhost:3000"

# AI Provider Configuration
AI_PROVIDER="gemini"
AI_MODEL="gemini-4-hydrogen"

# Execution Safety Limits
EXECUTION_TIMEOUT_MS=15000
MAX_INVESTIGATIONS_PER_HOUR=30
```
> *Note: If `GEMINI_API_KEY` is not provided, the platform automatically runs in **Sample Simulation Mode** for instant offline demonstration.*

### 3. Run Development Server
Start the Express server with Vite middleware:
```bash
npm run dev
```
Open your browser and navigate to `http://localhost:3000`.

### 4. Run Production Build
```bash
# Build Vite bundle
npm run build

# Start production server
npm start
```

---

## 🧪 Testing

Run the full Vitest suite covering API endpoints, RBAC enforcement, workflow states, and security rule invariants:

```bash
npx vitest run
```

---

## 📡 API Endpoints Reference

### **Health & System**
* `GET /api/health` — Returns system health status and AI provider configuration details.

### **Authentication (`/api/auth`)**
* `POST /api/auth/register` — Register new user (enforces non-escalated role assignment).
* `POST /api/auth/login` — Authenticate user and issue JWT token.
* `POST /api/auth/logout` — Revoke active token session.
* `POST /api/auth/reset-password` — Password reset flow.
* `GET /api/auth/me` — Fetch current user profile.

### **Core Resources (`/api`)**
* `GET /api/projects` — List member projects.
* `GET /api/services` — List project microservices.
* `GET /api/incidents` — List active/resolved incidents.
* `GET /api/telemetry` — Fetch telemetry bundle (logs, metrics, traces).

### **Workflow Engine (`/api/workflow`)**
* `POST /api/workflow/investigate` — Trigger AI root-cause investigation.
* `POST /api/workflow/reproduce` — Execute failure reproduction sandbox.
* `POST /api/workflow/remediate` — Generate structured remediation patch proposal.
* `POST /api/workflow/verify` — Run automated recovery verification.

---

## 🔐 Security Specification & Adversarial Protections

IncidentPilot AI is fortified according to `security_spec.md` against 12 core security attack vectors:

1. **Self-Role Escalation:** Direct registration as `administrator` is blocked unless validated against bootstrapped admin.
2. **Role Update Escalation:** Non-admins cannot alter user role attributes.
3. **Cross-User PII Read:** User PII is restricted to `/users/{userId}/private/info` and readable only by owner or admin.
4. **Shadow Field Injection:** Reject documents containing unmapped ghost attributes.
5. **Identity Spoofing:** Ownership attributes are bound strictly to `request.auth.uid`.
6. **Orphaned Resource Creation:** Sub-documents require validated parent existence.
7. **Unauthorized Project Access:** Gated by Master Gate `/projects/{projectId}/members/{uid}` check.
8. **ID Poisoning:** Document IDs strictly match `^[a-zA-Z0-9_-]+$` with length `<= 128`.
9. **Type Poisoning:** Strict type and string length validation.
10. **Immutable Field Tampering:** Fields like `createdAt` and `ownerId` cannot be updated post-creation.
11. **Audit Log Tampering:** `/auditLogs` are append-only (`update, delete: if false`).
12. **Unverified Email Spoofing:** Admin claims require `email_verified == true`.

---

## 📄 License

This project is open-source under the **MIT License**.

---

<p align="center">
  <b>IncidentPilot AI</b> — Built with ❤️ for SREs, DevOps Engineers, and System Architects.
</p>
