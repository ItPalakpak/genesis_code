---
type: memory
status: active
updated: 2026-10-14
---

# Tech Stack & Environment

> Central registry for host machine specifications, global defaults, and project-specific tech stacks across the vault.

## 1. Host Machine & Local Runtimes
- **OS:** Windows 11 Home / Pro (x64)
- **Shell:** PowerShell 5.1 / 7 (Windows terminal; cmd for batch launchers)
- **Editors:** Obsidian (knowledge base & notes), Antigravity IDE / VS Code / Cursor (code)
- **Installed Runtimes & CLIs:**
  - **Node.js:** `v22.19.0` (npm 10.x)
  - **PHP:** `8.5.4` (ZTS VC++ 2022 x64)
  - **Python:** `3.11.9`
  - **Git:** `2.52.0.windows.1`
  - **Rust / Cargo:** `1.96.0`
  - **Flutter SDK:** `3.35.3` (Dart `3.9.2`, channel stable)
  - **Docker:** Docker Desktop with Docker Compose v2
  - **Networking / Tunnels:** Cloudflared (Cloudflare Tunnels)

## 2. Global Default Stack (New Projects)
- **Frontend:** React 19 + Vite 8 + plain CSS (modular CSS classes, BEM naming, CSS variables/tokens in `index.css`; zero inline styles)
- **Backend:** Laravel 13 (PHP 8.3+) or Python FastAPI (FastAPI 0.115+, Pydantic v2)
- **Desktop:** Tauri v2 (Rust backend + web frontend)
- **Mobile:** Flutter 3.35+ (Dart 3.9.2)
- **Database:** PostgreSQL 16 (production), SQLite (prototypes)
- **Styling Standards:** CSS classes only in dedicated `.css` files adhering to `Professional_Codebase_Standards_Guide_v2.md`
- **Realtime / WebSockets:** Laravel Reverb (port 8085)
- **Deployment:** Docker Compose + Nginx reverse proxy + Cloudflare Tunnels

---

## 3. Project-Specific Tech Stacks

### 3.1 `ez_queue` — Enterprise Queuing & Department Management System
- **Path:** `01-Projects/ez_queue/`
- **Architecture:** Distributed multi-client microservices & monolith core

#### Subsystem Breakdown:
1. **Core Backend (`ez_q_backend/`)**
   - **Framework:** Laravel 13 (`laravel/framework: ^13.0`, PHP `^8.3`)
   - **Authentication:** Laravel Sanctum (`^4.3`), Firebase Admin JWT (`firebase/php-jwt: ^6.10`, `kreait/laravel-firebase: ^7.2`)
   - **Realtime WebSockets:** Laravel Reverb (`laravel/reverb: ^1.9`, default port `8085`)
   - **Database:** PostgreSQL 16 (`DB_CONNECTION=pgsql`) via Docker container `postgres:16-alpine`
   - **Cache & Queue:** Redis 7 (`redis:7-alpine`, phpredis) and database queue worker
   - **Document Generation:** Barryvdh DomPDF (`^3.1`), PhpSpreadsheet (`^5.6`)
   - **Backup Service:** rclone automated sync to Google Drive storage

2. **Web Frontend & Desktop Application (`ez_q_frontend/`)**
   - **UI Library & Bundler:** React 19 (`^19.2.4`), Vite 8 (`^8.0.1`)
   - **Desktop Shell:** Tauri v2 (`@tauri-apps/api: ^2.11.1`, `@tauri-apps/cli: ^2.11.2`)
   - **Routing:** React Router DOM v7 (`^7.13.1`)
   - **Styling:** Modular CSS tokens, modern-normalize (`^3.0.1`), zero inline styles
   - **Charts & Data Viz:** Recharts (`^3.8.0`)
   - **Icons:** Lucide React (`^1.7.0`)
   - **Realtime Client:** Laravel Echo (`^2.3.1`) + Pusher JS (`^8.4.3`)
   - **Voice Synthesizer (TTS):** Kokoro-JS (`^1.2.1`, Kokoro-82M ONNX model) with Web Speech API fallback
   - **Barcodes & QR:** `html5-qrcode: ^2.3.8`, `react-qr-code: ^2.0.18`
   - **Export Tools:** jsPDF (`^4.2.1`), ExcelJS (`^4.4.0`), html2canvas (`^1.4.1`)

3. **Specialized Terminals (`ez_q_kiosk/` & `ez_q_display/`)**
   - **Kiosk Terminal (`ez_q_kiosk/`):** Tauri v2 standalone fullscreen wrapper; POS58 thermal receipt printer integration (USB/Bluetooth PIN `0000`); native `rundll32` external browser delegation.
   - **TV Calling Display (`ez_q_display/`):** Tauri v2 fullscreen queue board screen with multi-voice audio announcements.

4. **Control Deck (`ez_q_deck/`)**
   - **Framework:** React 19, Vite 8, Tauri v2
   - **Console / Terminal:** `@xterm/xterm: ^6.0.0`, `@xterm/addon-fit: ^0.11.0`
   - **State / Sync:** Firebase SDK (`^12.12.1`), Lucide React

5. **Mobile Applications (`ez_q_remote/` & `ez_queue/`)**
   - **Remote Portal (`ez_q_remote/`):** Flutter 3.35+ (Dart 3.9.2), `flutter_inappwebview: ^6.1.5`, Firebase Core, Cloud Firestore, Firebase Messaging (FCM), Shorebird OTA Code Push (`shorebird.yaml`).
   - **Native Mobile (`ez_queue/`):** Flutter 3.35+, Riverpod (`flutter_riverpod: ^2.6.1`), GoRouter (`go_router: ^14.2.7`), Google Fonts.

6. **Machine Learning & Analytics Service (`ml_service/`)**
   - **Runtime:** Python 3.11.9
   - **API Framework:** FastAPI (`>=0.115.0`), Uvicorn (`>=0.30.0`), Pydantic v2
   - **Database ORM:** SQLAlchemy 2 (`>=2.0.0`), psycopg2-binary
   - **Predictive Models:** Scikit-learn (`>=1.3.0`), XGBoost (`>=2.0.0`), pandas, numpy
   - **Reporting & Cache:** ReportLab (`>=4.0.0`), Matplotlib, Redis (`>=5.0.0`)
   - **Port:** 5001

7. **Production & Containerization Infrastructure**
   - **Docker Compose:** `docker-compose.prod.yml` orchestrating Nginx reverse proxy, Laravel backend, Laravel queue-worker, Laravel Reverb, Python ML service, PostgreSQL 16, and Redis 7.
   - **Tunnels:** Cloudflare Tunnels (`cloudflared`) exposing Frontend (`5173`), API (`8000`), and WebSockets (`8085`).
   - **Production Domain:** `https://ustp.ez-queue.com`

8. **Predecessor (`QueueSys/`)**
   - Still maintained as its own project. See section 3.2.

---

### 3.2 `queuesys` — CodeIgniter 4 Queue System (capstone version)
- **Path:** `C:\xampp\htdocs\QueueSys` (outside the vault). Notes: `01-Projects/queuesys/`. Guide: `CLAUDE.md` in the repo.
- **Core:** CodeIgniter `4.6.4`, PHP `^8.1`, run with XAMPP PHP `8.2.12` (`C:\xampp\php\php.exe`, not the 8.5 on PATH)
- **Database:** MySQL `queue_system` via MySQLi (XAMPP). No migrations; schema from SQL dumps
- **PHP libs:** dompdf `^3.1`, chillerlan/php-qrcode `^6.0`, firebase/php-jwt `^7.0`; PHPUnit `^10.5`
- **Realtime:** SSE + Node Socket.IO (`websocket-server/`, port 3000)
- **Analytics:** FastAPI `0.115.12`, SQLAlchemy 2, PyMySQL, pandas (`analytics_service/`, port 8001)
- **Clients:** Electron (`client-app/` kiosk/staff/TV, `desktop-app/`), electron-builder Windows installers
- **Deploy:** LAN + Cloudflare Quick Tunnel via `server-launcher/`; Firebase RTDB + FCM

### 3.3 Modular Extension Slot (Future Projects)
> When initializing new projects (e.g., `B-Sim AI`, `TalaLog`), replicate the section schema below:
<!--
### 3.X `<project_slug>` — <Project Name>
- **Path:** `01-Projects/<project_slug>/`
- **Frontend:** ...
- **Backend:** ...
- **Database:** ...
- **Key Dependencies:** ...
-->

---

## 4. Engineering Guardrails & Rules of Thumb
- **Standards Guide Reference:** Always align code with [`Misc/Documents/Professional_Codebase_Standards_Guide_v2.md`](file:///c:/Users/Acer/dev/vibe-vault/01-Projects/ez_queue/Misc/Documents/Professional_Codebase_Standards_Guide_v2.md).
- **Surgical Edits Only:** Modify only targeted lines; preserve surrounding formatting and conventions.
- **Styling Integrity:** Zero inline styles. Use CSS classes in dedicated stylesheets adhering to BEM naming and root design tokens.
- **Async & Queues:** Offload heavy PDF generation, spreadsheet exports, and ML training to async workers or background queues.
- **Stability Over Novelty:** Prioritize proven, well-documented tooling; containerize with Docker when preparing for deployment.
