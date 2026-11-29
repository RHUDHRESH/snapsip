# SnapSip — Menu Shazam & Barista Waste Radar

[![CI](https://github.com/RHUDHRESH/snapsip/actions/workflows/ci.yml/badge.svg)](https://github.com/RHUDHRESH/snapsip/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16.4-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Node.js 24](https://img.shields.io/badge/Node.js-24_SQLite-339933?logo=node.js&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-amber)

> **One Closed-Loop JTBD**: Snap any specialty café menu + dial **Kick, Sweet & Vibe** → AI reads both the menu and the café's live expiring pastry tray in a single pass → prints a counter-ready **Barista Ticket** with a discounted zero-waste pastry pairing → 1-tap claim atomically updates the **Barista Waste Radar** over Server-Sent Events (SSE).

---

## Architecture

```mermaid
flowchart LR
    subgraph Customer["Customer PWA (/)"]
        CAM["Camera / Photo / Demo Menu PNG"]
        DIAL["Kick · Sweet · Vibe + Dietary"]
        TC["Signed Taste Card (HS256, PII-free)"]
    end

    subgraph API["Next.js 16 API (Cloud Run / Vercel)"]
        AUTH["JWT RBAC (jose + scrypt)"]
        VAL["Zod v4 + Magic-Byte Guard + O(1) Rate Limit"]
        SCAN["POST /api/scan"]
        CLAIM["POST /api/tickets/claim (Atomic TX)"]
        SSE["GET /api/radar/stream (SSE)"]
    end

    subgraph AI["AI & Storage"]
        LLM["NVIDIA NIM (nemotron-3.5-bolt-e4b)\n+ Optional Gemini 4 Hydrogen Vision"]
        DB["node:sqlite WAL\n(scans · inventory · flash_combos · claimed_tickets)"]
    end

    subgraph Radar["Barista Waste Radar (/dashboard)"]
        KPI["Live Room Cravings + Waste Rescued ($)"]
        INV["Closing Pastry Trays (+/-)"]
        FLASH["1-Click Off-Peak Flash Combos"]
    end

    CAM & DIAL --> VAL --> SCAN --> LLM --> DB
    CLAIM --> DB --> SSE --> KPI
    INV <--> DB
    FLASH --> LLM --> DB
    TC <--> AUTH
```

---

## Core Features

- **5-Second Menu Shazam (`/`)**: Live camera viewfinder (`getUserMedia`), photo upload, optional custom chalkboard specials input, or 1-tap canvas-rendered Demo Menu Board PNG.
- **Unified AI Drink + Zero-Waste Pastry Pairing**: Single inference pass via **NVIDIA NIM (`nvidia/nemotron-3.5-bolt-e4b`)** (or optional **Gemini 4 Hydrogen** via `@google/genai`) returning a 3-step AI Decision Trace, counter-ready thermal barista ticket, and discounted expiring pastry match.
- **Atomic Waste Rescue (`POST /api/tickets/claim`)**: 1-tap ticket claim executes a `BEGIN IMMEDIATE` SQLite transaction (`WHERE quantity_left > 0`), decrementing closing tray count and incrementing rescued retail revenue live on `/dashboard`.
- **Portable Signed Taste Card (`/api/taste-card`)**: PII-free HMAC-SHA256 JWT (isolated signing secret + audience) reusable across cafés without account creation.
- **Real-Time Barista Waste Radar (`/dashboard`)**: Strict `manager`-only JWT RBAC, live SSE telemetry stream, tray controls, and 1-click AI Flash Combo generation & publishing straight onto the Customer screen.

---

## Security Posture

| Control | Implementation |
| :--- | :--- |
| **Authentication & RBAC** | `jose` HS256 JWTs in `HttpOnly; SameSite=Lax` cookies; `requireRole(req, ["manager"])` returns `401`/`403` on unauthorized access |
| **Credential Storage** | Salted `crypto.scryptSync` + constant-time `crypto.timingSafeEqual` |
| **Token Isolation** | Separate `TASTE_CARD_SECRET` & `aud` prevents Taste Cards from being replayed as session JWTs |
| **Media Upload Guard** | Binary magic-byte inspection (`JPEG`, `PNG`, `WebP`) + 6 MiB cap (blocks spoofed SVG/HTML uploads) |
| **Prompt-Injection Defense** | Menu text framed as untrusted data; all LLM outputs validated through strict Zod v4 schemas |
| **DoS Protection** | $O(1)$ bounded LRU rate limiter (`maxKeys = 10,000`) + 22s upstream inference timeout |
| **Dependency Hygiene** | `npm audit --omit=dev` verified clean (`0` production vulnerabilities) |

---

## Quickstart (Local)

```bash
git clone https://github.com/RHUDHRESH/snapsip.git
cd snapsip
npm install
cp .env.example .env.local
# Add NVIDIA_API_KEY (or GEMINI_API_KEY) to .env.local
npm run dev
```

- **Customer Menu Scanner**: `http://localhost:3000/`
- **Barista Waste Radar**: `http://localhost:3000/dashboard` (`manager@roastlab.cafe` / `barista-radar-2026` in dev)
- **Health Check**: `http://localhost:3000/api/health`

---

## Deployment

- **Google Cloud Run + Vercel Split Architecture**: Full Secret Manager, Cloud Run (`Dockerfile`, Node 24, `0.0.0.0:8080`), and Vercel first-party `/api/*` rewrite instructions are in [DEPLOY.md](./DEPLOY.md).
- **Design System**: Documented in [DESIGN.md](./DESIGN.md) and [PRODUCT.md](./PRODUCT.md) (OKLCH color roles, `Fraunces` / `Plus Jakarta Sans` / `JetBrains Mono`, GPU-only motion, `prefers-reduced-motion`).

---

## Verification

```bash
npm run typecheck   # Strict TypeScript (noUncheckedIndexedAccess)
npm test            # 14 Vitest unit & end-to-end API RBAC tests
npm run build       # Production standalone Next.js 16 build
npm audit --omit=dev
```
