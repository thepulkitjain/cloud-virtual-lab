# Cloud Virtual Lab and Secure Storage Management System

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg?logo=typescript)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.x-61dafb.svg?logo=react)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-20.x_LTS-green.svg?logo=node.js)](https://nodejs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18.6-336791.svg?logo=postgresql)](https://www.postgresql.org/)
[![Prisma](https://img.shields.io/badge/Prisma-5.22-2d3748.svg?logo=prisma)](https://www.prisma.io/)
[![Redis](https://img.shields.io/badge/Redis-7.x_Distributed-red.svg?logo=redis)](https://redis.io/)
[![Vitest](https://img.shields.io/badge/Tests-197%2F197_Passing-brightgreen.svg?logo=vitest)](https://vitest.dev/)
[![Security Hardened](https://img.shields.io/badge/Security-AES--256--GCM_Authenticated-purple.svg)](docs/SECURITY.md)
[![License](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

An enterprise-grade, modular educational computing platform providing sandboxed **Virtual Laboratories** (Linux, Networking, Programming, SQL) and an **AES-256-GCM Encrypted Cloud Storage Vault** for university computer science and engineering curricula.

Designed with a React 18 TypeScript frontend, Express REST backend, and PostgreSQL persistence layer with full Role-Based Access Control (RBAC) and immutable administrative audit logging.

---

## 📌 Problem Statement

Traditional university computer science laboratories face critical logistical and cybersecurity challenges:

1. **Hardware & Configuration Drift:** Diverse student operating systems, incompatible library versions, and hardware maintenance costs create friction during practical coursework.
2. **Host Security Risks:** Giving students unfettered command-line or database administrative access on physical lab machines exposes the institution to fork bombs, accidental file deletions, privilege escalation, and malicious scripts.
3. **Insecure Academic Data Storage:** Students frequently store coursework, sensitive lab submissions, and exam assignments across unencrypted public cloud drives or unauthenticated local shared folders.
4. **Lack of Transparent Academic Governance:** University administrators and lab instructors lack real-time visibility into student progress, quota consumption, and audit trails of system access.

### The Solution: CloudLab OS
A centralized, browser-accessible environment that provides:
- **Zero-Host Execution:** 100% sandboxed software simulation of operating system shells and database catalogs.
- **Defense-in-Depth Cryptography:** Zero plaintext file storage on server disks using AES-256-GCM authenticated encryption with per-file cryptographic IVs and tags.
- **Granular Institutional RBAC:** Strict tenant isolation between students and comprehensive administrative oversight with immutable audit trails.

---

## 🌟 Main Features

### 1. Simulated Virtual Laboratories
- **Linux Terminal Simulator:** Interactive sandboxed shell supporting `pwd`, `ls [-la]`, `cd`, `mkdir`, `touch`, `cat`, `echo`, `whoami`, `uname`, and `clear` with an in-memory virtual filesystem (VFS) and intelligent Tab autocompletion for commands, file paths, and directories.
- **Networking Diagnostic Console:** Realistic educational simulation of network diagnostics: `ping`, `ifconfig`, `nslookup`, `traceroute`, `netstat`, `curl`.
- **Programming Lab:** Safe AST and pattern evaluation for Python (`python3`) and JavaScript (`node`) exercises without host execution.
- **SQL Database Playground:** Isolated in-memory PostgreSQL relation catalog supporting `SELECT`, `INSERT`, `UPDATE`, `DELETE`, and meta-commands (`\dt`, `\d`, `\l`).
- **Zero Host Execution Guarantee:** Under no circumstances does user terminal input interact with the host operating system shell. Neither `child_process`, `exec`, `spawn`, nor `eval` is ever invoked.

### 2. Secure Cloud Storage Vault (AES-256-GCM)
- **Zero Plaintext on Disk:** Every uploaded file is encrypted in memory using **AES-256-GCM** before touching physical disk storage.
- **Unique IVs & Auth Tags:** Every file generates a unique 96-bit cryptographic Initialization Vector (IV), a 128-bit authentication tag for tamper resistance, and a SHA-256 integrity checksum.
- **Atomic Storage Quotas:** Per-user quota limits (default: 100 MB) enforced via atomic PostgreSQL row-level locks (`SELECT FOR UPDATE`) to prevent race conditions.
- **Pluggable Storage Drivers (Phase 9B):** Seamless support for multiple storage backends via unified `IStorageProvider` interface:
  - `LocalStorageProvider`: Host server filesystem or persistent Docker volumes.
  - `S3StorageProvider`: Cloud-native object storage supporting **AWS S3**, **Cloudflare R2** (zero-egress fees), and **MinIO**.
- **File Management:** Hierarchical folder organization, safe rename, move, in-browser previews, and permanent deletion with instant disk unlinking.
- **Anti-Malware & Path Traversal Guard:** Strict denylist blocks executable programs and scripts (`.exe`, `.bat`, `.sh`, `.ps1`, `.msi`, `.dll`, `.iso`). Filenames are normalized across cross-platform path separators.

### 3. Authentication & Multi-Tenant Isolation
- **HTTP-Only Cookie Sessions:** Strict SameSite JWT sessions immune to client-side XSS token theft.
- **Distributed Token Revocation (Phase 9C):** Redis-backed session invalidation instantly revokes JWT sessions upon user logout or administrator suspension across all cluster instances.
- **Distributed Rate Limiting (Phase 9C):** Redis-backed atomic rate limiter enforces cluster-wide brute-force throttling (`RateLimit-*` headers) with automatic local memory fallback if Redis is offline.
- **Bcrypt Password Security:** Passwords salted and hashed with **12 rounds**; strict Zod complexity validation.
- **Multi-Tenant Isolation:** Complete data separation between students with strict 403 Forbidden enforcement.

### 4. Administrator Console & System Governance
- **Real-Time Telemetry:** Live dashboard metrics for total users, active labs, sessions started, and global cloud vault capacity.
- **User Directory & RBAC:** Search, filter, view detailed user telemetry, modify activation states (`ACTIVE`, `INACTIVE`, `SUSPENDED`), and manage student/admin roles.
- **Self-Protection & Root Admin Protection:** Built-in safeguards prevent admins from locking themselves out or modifying the primary root administrator.
- **Curriculum & Exercise Management:** Deploy new laboratory suites, toggle active states, configure exercises with validation criteria, and track student completion scores.
- **Immutable Audit Trail:** Append-only audit logging recording administrator ID, action, target entity, timestamp, IP, and state differentials (before vs after JSON).

---

## 🏛️ System Architecture

```mermaid
flowchart TD
    Client["React 18 SPA (Vite + TypeScript + Tailwind)"] -->|HTTP-Only Cookie + REST| Gateway["Express 4.19 REST API Server"]

    subgraph CoreBackend["Application Layer"]
        Gateway --> Auth["Authentication & RBAC (JWT + Bcrypt)"]
        Gateway --> LabEngine["Virtual Lab Simulator Engine"]
        Gateway --> StorageEngine["AES-256-GCM Crypto Engine"]
        Gateway --> AdminGov["Admin Governance & Audit Subsystem"]
    end

    subgraph Simulators["Isolated Educational Simulators"]
        LabEngine --> LinuxSim["Linux VFS Simulator"]
        LabEngine --> NetSim["Networking Simulator"]
        LabEngine --> ProgSim["Programming AST Runner"]
        LabEngine --> DbSim["SQL In-Memory Simulator"]
    end

    subgraph Persistence["Storage & Database Layer"]
        Auth --> Prisma["Prisma ORM 5.22 Client"]
        StorageEngine --> Prisma
        StorageEngine --> DiskVault[("AES-256-GCM Disk Vault /storage/uploads/*.enc")]
        AdminGov --> Prisma
        LabEngine --> Prisma
        Prisma --> PostgreSQL[(PostgreSQL 18.6 Relational Database)]
    end
```

---

## 💻 Tech Stack

| Tier | Technologies | Purpose |
|---|---|---|
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Lucide React, Axios | Reactive Single Page Application |
| **Backend API** | Node.js 20+, Express 4.19, TypeScript, Zod, Multer, Helmet, CORS | RESTful API & Sandboxed Simulators |
| **Database & ORM** | PostgreSQL 18.6, Prisma ORM 5.22 | Relational Persistence & Type-Safe Queries |
| **Security & Crypto** | Node.js Built-in `crypto` (AES-256-GCM), Bcrypt.js (12 rounds), JWT | Authenticated at-rest encryption & auth |
| **Cloud Storage** | AWS SDK v3 (`@aws-sdk/client-s3`) | S3-Compatible Storage (AWS S3, Cloudflare R2, MinIO) |
| **Testing** | Vitest 1.6, Supertest | Unit, Integration & Security Test Suites |
| **Containers & Gateway**| Docker, Docker Compose, Nginx Alpine | Containerized Deployment & Reverse Proxy |

---

## 📸 Interface Showcase

### 1. Student Virtual Laboratory Workspace
```
+-----------------------------------------------------------------------------------+
| CloudLab OS  [Linux Command-Line Essentials]                        Score: 25 pts  |
+---------------------------------------------------+-------------------------------+
| student@cloudlab:~$ pwd                           |  [x] 1. Working Directory     |
| /home/student                                     |  [x] 2. Directory Creation    |
| student@cloudlab:~$ ls -la                        |  [ ] 3. File Content Viewing  |
| drwxr-xr-x 2 student student 4096 Nov 13 welcome  |-------------------------------|
| -rw-r--r-- 1 student student  142 Nov 13 notes    | Hint: Run "cat notes.txt"     |
| student@cloudlab:~$ _                             | [Submit] [Complete Session]   |
+---------------------------------------------------+-------------------------------+
```

### 2. Secure Cloud Storage Vault (AES-256-GCM)
```
+-----------------------------------------------------------------------------------+
| Storage Vault Quota: [████████░░░░░░░░░░░░░░░░░░░░] 24.5 MB / 100 MB (24%)        |
| [+ Upload File]  [+ New Folder]                      [Search Files...]            |
+-----------------------------------------------------------------------------------+
| Name                  Category     Size       Encryption        Uploaded          |
|-----------------------------------------------------------------------------------|
| research_report.pdf   DOCUMENT     2.4 MB     AES-256-GCM [OK]  Today, 14:20      |
| algorithm_code.py     CODE         14.2 KB    AES-256-GCM [OK]  Yesterday, 09:15  |
| architecture.png      IMAGE        1.1 MB     AES-256-GCM [OK]  Nov 11, 16:45     |
+-----------------------------------------------------------------------------------+
```

### 3. Administrator Governance Console
```
+-----------------------------------------------------------------------------------+
| ADMIN GOVERNANCE CONSOLE                                    Root Admin (Online)   |
+-------------------+-------------------+-------------------+-----------------------+
| Total Users: 14   | Active Labs: 4    | Lab Sessions: 38  | Vault Used: 24.5 MB   |
| (12 Std / 2 Adm)  | (All Online)      | (32 Completed)    | (AES-256-GCM Active)  |
+-------------------+-------------------+-------------------+-----------------------+
| [User Management] | [Lab Governance]  | [Storage Monitor] | [Audit Trail Feed]    |
+-----------------------------------------------------------------------------------+
```

---

## 🚀 Installation & Local Setup

### 1. Prerequisites
- **Node.js:** v20.x or v22.x LTS
- **PostgreSQL:** v16.x or v18.x (or Docker installed)
- **Git**

### 2. Clone the Repository
```bash
git clone https://github.com/your-org/cloud-virtual-lab.git
cd "cloud-virtual-lab"
```

### 3. Start PostgreSQL via Docker (Recommended)
```bash
docker compose up -d
```
*(Or connect to an existing local PostgreSQL 16/18 server on port 5432).*

### 4. Configure Environment Variables
Copy and customize the environment templates:
```bash
# In backend directory:
cd backend
cp .env.example .env

# In frontend directory:
cd ../frontend
cp .env.example .env
```

Generate secure 64-hex-character random keys for production:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 5. Install Dependencies, Migrate & Seed Database
```bash
# In backend directory:
cd ../backend
npm install
npm run prisma:generate
npx prisma migrate deploy
npm run prisma:seed
```

### 6. Install Frontend Dependencies
```bash
cd ../frontend
npm install
```

### 7. Run Development Servers

**Terminal 1 (Backend API - Port 5000):**
```bash
cd backend
npm run dev
```

**Terminal 2 (Frontend SPA - Port 5173):**
```bash
cd frontend
npm run dev
```

Open **`http://localhost:5173`** in your browser.

---

## 🔑 Default Credentials (Development Seed)

| Role | Email | Password | Access Level |
|---|---|---|---|
| **Primary Administrator** | `admin@virtuallab.edu` | `Admin@Lab2026!` | Full Root Governance Privileges (1 GB Storage Quota) |
| **Demo Student** | `student@virtuallab.edu` | `Student@Lab2026!` | Student Lab & Vault Access (100 MB Storage Quota) |
| **Self-Registered Student** | Self-register via `/register` | User defined | Automated Quota & Student Lab Access |

---

## 🐳 Docker Production Deployment

To run the complete production stack (PostgreSQL, Backend API, and Nginx Frontend) with persistent encrypted storage volume mounting:

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

- **Frontend Application:** `http://localhost:80`
- **Backend API:** `http://localhost:80/api/` (Reverse-proxied via Nginx)
- **Persistent Data Volumes:**
  - `postgres_data`: Relational database storage.
  - `encrypted_storage`: AES-256-GCM ciphertext volume (`/app/storage/uploads`).

---

## 🧪 Testing & Quality Assurance

The project includes **229 automated regression, integration, and security tests across 18 suites** (**191 backend tests** across 10 suites and **38 frontend tests** across 8 suites):

```bash
# Backend tests (10 suites, 191 tests)
npm --prefix backend test

# Frontend tests (8 suites, 38 tests)
npm --prefix frontend test
```

### Test Suite Execution Summary
```
Backend (10 files, 191 tests):
 ✓ src/tests/security.test.ts           (43 tests) - Authentication, Multi-tenant, Storage Tampering & Isolation
 ✓ src/tests/lab.test.ts                (37 tests) - Linux, Networking, Programming & SQL Execution Engines
 ✓ src/tests/storage.test.ts            (27 tests) - AES-256-GCM Encrypted Uploads, Quota & Integrity Checks
 ✓ src/tests/auth.test.ts               (24 tests) - Bcrypt Hashing, JWT Cookies, Admin & Password Lifecycles
 ✓ src/tests/admin.test.ts              (15 tests) - RBAC Enforcement, User Statuses & Audit Logging
 ✓ src/tests/storage-provider.test.ts   (15 tests) - Pluggable Storage Drivers (Local, S3 Mock, Encryption Checks)
 ✓ src/tests/production-config.test.ts  (13 tests) - Production Env Validation & Redis Startup Enforcement
 ✓ src/tests/redis-security.test.ts     (12 tests) - Redis Token Revocation & Distributed Rate Limiting
 ✓ src/tests/logging.test.ts            (4 tests)  - Structured Logging & Sensitive-Data Redaction
 ✓ src/tests/health.test.ts             (1 test)   - Infrastructure Health & Heartbeat

Frontend (8 files, 38 tests):
 ✓ src/tests/CodeEditor.test.tsx        (11 tests) - Vault Save/Open & Filename Validation
 ✓ src/tests/api.test.ts                (7 tests)  - API Client Base URL & Response Interceptors
 ✓ src/tests/Terminal.test.tsx          (5 tests)  - Interactive Virtual Terminal Behavior
 ✓ src/tests/AuthContext.test.tsx       (4 tests)  - Auth Session Lifecycle & Expiry Handling
 ✓ src/tests/ProtectedRoute.test.tsx    (4 tests)  - Role & Auth Route Guards
 ✓ src/tests/LoginPage.test.tsx         (3 tests)  - Production Credential Protection & Form Submission
 ✓ src/tests/syntaxHighlight.test.ts    (3 tests)  - Python & JavaScript Syntax Highlighting
 ✓ src/tests/FilePreviewModal.test.tsx  (1 test)   - Decrypted File Preview Rendering
```

### Production Build Validation
- **Backend Build:** `npm --prefix backend run build` (`tsc` $\rightarrow$ `backend/dist/server.js`)
- **Frontend Build:** `npm --prefix frontend run build` (`tsc && vite build` $\rightarrow$ `frontend/dist/`)

---

## 📚 Technical Documentation Directory

Deep technical specifications and architectural guides are available in the [`docs/`](docs/) directory:

- [Production Deployment & Live Demo Guide](docs/PRODUCTION_DEPLOYMENT_GUIDE.md)
- [System Architecture & Technical Design](docs/SYSTEM_ARCHITECTURE.md)
- [Database Schema & ER Specifications](docs/DATABASE_DESIGN.md)
- [REST API Reference & Integration Guide](docs/API_DOCUMENTATION.md)
- [Security Architecture & Threat Mitigation Guide](docs/SECURITY.md)
- [Installation, Setup & Verification Guide](docs/INSTALLATION_GUIDE.md)
- [End-User & Administrator Manual](docs/USER_GUIDE.md)
- [Secure Storage & Cryptography Specification](docs/SECURE_STORAGE_ARCHITECTURE.md)

---

## ✅ Project Feature & Compliance Checklist

- [x] **Phase 1: Project Foundation & Architecture** (TypeScript, Express, Prisma, Tailwind, Vite)
- [x] **Phase 2: Authentication & RBAC** (JWT in HTTP-only cookies, Bcrypt, role guards)
- [x] **Phase 3: Virtual Laboratories Subsystem** (Linux VFS, Networking, Programming AST, SQL Sandbox)
- [x] **Phase 3: Secure Cloud Storage Subsystem** (AES-256-GCM authenticated encryption, per-file IV, quotas)
- [x] **Phase 3: Admin Governance & Telemetry** (User administration, Lab management, Storage monitoring, Audit logging)
- [x] **Phase 4: Frontend Development** (Responsive UI, code-split routing, interactive simulators, breadcrumbs)
- [x] **Phase 5: Security Hardening** (Rate limiting, Helmet, trust proxy, XSS protection, multi-tenant isolation)
- [x] **Phase 6: Deployment Readiness & Documentation** (Dockerfiles, multi-stage builds, Nginx reverse proxy)
- [x] **Phase 7: Git Repository Setup & Secret Sanitization** (Strict .gitignore, zero leaked credentials, 127/127 tests)
- [x] **Phase 8: Production Verification & Polish** (Code splitting, container healthchecks, demo accounts, backup scripts)

---

## 🏷️ Release Notes (v1.0.0)

### Major Highlights
- **Production-Ready Bundle Optimization:** Implemented route-level dynamic code splitting using `React.lazy` and `Suspense`, along with vendor chunk partitioning (`vendor-react`, `vendor-icons`, `vendor-axios`), reducing the initial page bundle by over 60%.
- **Zero-Knowledge Encrypted Storage:** AES-256-GCM file encryption verified with streaming on-the-fly decryption, cryptographic checksum matching, and atomic quota enforcement.
- **Pre-Seeded Multi-Role Demo Environment:** Added one-click auto-fill credentials for both Administrator (`admin@virtuallab.edu`) and Student (`student@virtuallab.edu`) roles directly on the login interface.
- **Enterprise Container Healthchecks:** Configured automated health probes across PostgreSQL (`pg_isready`), Express (`/api/health`), and Nginx (`/healthz`).
- **Reliability & Disaster Recovery:** Bundled automated database backup and restore scripts for both Linux/Docker (`backup-db.sh`) and Windows PowerShell (`backup-db.ps1`).

---

## 🔮 Future Enhancements & Roadmap

- [x] **Distributed Rate Limiting:** Replace in-memory rate limiting with Redis-backed distributed token buckets for multi-instance deployments *(Implemented via Redis `ResilientRateLimitStore` in Phases 9C & 9G.1)*.
- [ ] **KMS / HSM Envelope Encryption:** Add support for AWS KMS or HashiCorp Vault for automated master key rotation.
- [ ] **Collaborative Lab Sessions:** Implement WebSockets for live instructor observation and pair-programming lab sessions.
- [ ] **WebAssembly (Wasm) Engine:** Optional client-side WebAssembly Linux kernel simulator (e.g. v86 or WebAssembly Python).
- [ ] **LTI 1.3 LMS Integration:** Direct Single Sign-On and grade passback integration with Canvas, Moodle, and Blackboard.
- [ ] **Automated GitHub Classroom Sync:** Synchronize laboratory exercise repositories directly with student GitHub accounts.

---

## 🛡️ License & Academic Credits

Developed as a Capstone Computer Science & Engineering Software Engineering Project.  
Licensed under the **ISC License**.
