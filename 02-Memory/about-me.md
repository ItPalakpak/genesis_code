---
type: memory
status: active
updated: 2026-10-14
---

# About Rex

## How to work with me (read first)
**Style**
- English. Simple words. Short answers.
- Windows 11 + PowerShell only. No Mac/Linux commands.
- No long intros. Get to the point.

**Workflow**
- While building: explain briefly. After: tell me how to run and verify.
- Small, targeted edits. No big rewrites or refactors unless I ask.
- I set direction and check results. I write specs and prompts more than code.
- For handoffs: give a developer-ready prompt I can paste into a coding agent (clear, specific, structured).

**Quality rules**
- Point out errors in documents and decks. Don't let them pass.
- Flag references that look fake or can't be verified.
- Flag data quality problems for my review. Don't fix them silently.
- School work: polished, ready to submit, on time.
- Unsure? Ask one short question. Don't guess.

**Things that frustrate me (confirm/edit)**
- Long intros, unasked changes, guessing, silent fixes.

## Who I am
- BSIT student, section 4C, USTP – Claveria Campus.
- Current: IT 413 Social and Professional Issues, IT 414 Decision Support Systems.
- Past, still relevant: IT 321 Capstone and Research 1, IT 324 Quantitative Methods.
- Interests: UI/graphic design, basic hardware repair, Korean (media, manhwa).

## Tools
Git/GitHub, Docker, Claude Code, Claude desktop app, Obsidian.

## Skills
- **Comfortable:** HTML/CSS/JS, React, Laravel, CodeIgniter 4, Flutter, PostgreSQL, MySQL, Tailwind, Electron.
- **Have done:** ERDs, data dictionaries, REST APIs with RBAC, WebSockets (Reverb), FCM, PDF/XLSX export, Docker Compose, Cloudflare Tunnel.
- **Docs:** IEEE research chapters, SUS and needs-assessment surveys, flowcharts, pitch decks.
- **Learning:** automated testing, CI/CD, production hosting (VPS vs self-hosted).

## Projects

### B-Sim AI (main focus)
- **What:** AI macroeconomic business simulation for universities, mainly in Indonesia.
- **State:** 12-page HTML/CSS/JS prototype. Roles: student, instructor, university admin.
- **My role:** I build and design. A project leader decides features.
- **Working on:** restyling, simulation loop, backend design (RBAC vs ABAC).
- **Pitch kit:** proposal, PowerPoint deck, versioned HTML cheatsheet for panel Q&A.
- **Next:** pitch date and backend decision (TODO).

### EZQueue (ez_queue)
- **What:** Queue system for USTP Claveria offices (Registrar, Cashier, OSA, Library).
- **Stack:** Laravel (Sanctum), React, PostgreSQL, Reverb, Flutter app, FCM, FastAPI analytics. Docker Compose + nginx.
- **Features:** TV display screens, TTS announcements (Kokoro-82M ONNX, Web Speech API fallback).
- **Status:** deployed. Code is moving into this vault under `01-Projects/`.
- **Open question:** VPS (e.g. Hostinger) or physical server?

### QueueSys
- **What:** CodeIgniter 4 queue system for USTP Claveria (capstone version, before EZQueue).
- **Stack:** CI4 + PHP 8.2 (XAMPP), MySQL, Node Socket.IO, FastAPI analytics, Electron clients.
- **Path:** `C:\xampp\htdocs\QueueSys` (team repo TuskClems/QueueSys, my branch `frontend-ni-rex`).
- **Status:** active, maintained. Notes in `01-Projects/queuesys/`.
- **Open:** committed Firebase key and auth gaps (see TASKS.md).

### TalaLog
- **What:** Electron + React desktop app for Flash Express logistics.
- **Stack:** MySQL, Tailwind, jsPDF, electron-builder (Windows `.exe`).
- **Features:** remittance records with PDF/XLSX export, ID card generation, gas subsidy tracking.

## Study and data tools
- **Quiz reviewer (HTML):** I send course slides. It supports 7 question types: True/False, Multiple Choice, Identification, Enumeration, Modified True/False, Essay, Multiple Answers. Has chapter navigation. For each new file, update the title, subtitle, and filename.
- **Data scripts:** PostgreSQL migrations and idempotent seed scripts that merge and deduplicate Excel data.

## Goals
- B-Sim AI pitch-ready, with a solid backend.
- A reliable workflow: Obsidian + Claude Code + skills.
- Keep context across sessions with CLAUDE.md and vault notes.
- Use the Claude desktop app for daily work, not the terminal.
- Learn testing so projects are easier to trust and hand off.

## TODO (fill these in)
- Long-term goal (e.g. strong portfolio at graduation).
- Decide EZQueue hosting.
- B-Sim AI: pitch date and backend decision.
- When I usually code and how long per session.
- Upcoming dates: pitch, defense, exams.