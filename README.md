# Mutex — Placement Coordination System

Real-time interview queue management, multi-panel coordination, and candidate evaluation platform built for high-throughput campus placement drives.

---

## Tech Stack

- **Backend**: Node.js, Express 5, TypeScript, Socket.IO 4, Prisma 5 (`postgresql`), Redis 7 (`ioredis` + atomic Lua scripts), JWT (`jsonwebtoken`), `bcryptjs`, `groq-sdk`
- **Frontend**: Next.js `16.2.12` (App Router, Turbopack, `src/proxy.ts` route protection), React 19, Tailwind CSS v4, Zustand (persisted under `'mutex-auth-storage'`), Socket.IO client, `jose`, `papaparse`
- **Infrastructure & Testing**: Docker & Docker Compose (`node:20-alpine`, `postgres:15-alpine`, `redis:7-alpine`), Jest 30 (`ts-jest` + Supertest), Playwright

---

## Repository Structure

```text
Mutex/
├── backend/
│   ├── Dockerfile                 # Multi-stage TypeScript + Lua + Prisma runtime build
│   ├── jest.config.js             # Points test runs at *_test DB and Redis DB /15
│   ├── prisma/
│   │   ├── schema.prisma          # PostgreSQL schema
│   │   ├── migrations/            # Ordered SQL migrations (including partial unique indexes)
│   │   ├── seed-helper.js         # Shared default seed data (ended, live & setup drives)
│   │   └── seed.js                # Idempotent Docker bootstrap script
│   ├── scripts/                   # Seeding, load-test, AI summary, and diagnostic scripts
│   ├── src/
│   │   ├── controllers/           # Auth, setup, action, interviewer, student handlers
│   │   ├── middleware/            # Role + panel/student JWT scoping
│   │   ├── redis/scripts/         # Atomic Lua queue scripts (callNext, manualOverride, etc.)
│   │   ├── routes/                # Express route modules
│   │   ├── services/              # Action orchestration & Groq AI summary generation
│   │   ├── socket/                # Role-scoped Socket.IO state sync & broadcasts
│   │   └── server.ts              # Express + Socket.IO entrypoint & /health probe
│   └── tests/                     # 13 Jest unit, concurrency, scoping, and API integration suites
├── frontend/
│   ├── Dockerfile                 # Multi-stage Next.js standalone build
│   ├── src/
│   │   ├── app/                   # Portals: /, /login, /staff/login, /coordinator, /spc, /interviewer, /student, /display
│   │   ├── components/            # NavBar, Modal, SocketProvider
│   │   ├── proxy.ts               # Next.js 16 proxy protecting /coordinator and /spc routes
│   │   └── store/                 # Persisted Zustand auth + real-time drive/student state
│   ├── scripts/                   # Playwright screenshot & portal verification utilities
│   └── tests/                     # Playwright E2E specs
├── docs/                          # Planning and verification reports
├── .env.example                   # Optional root env overrides for full-stack Docker Compose
└── docker-compose.yml             # Full-stack Compose: Postgres 15, Redis 7, Backend (:3001), Frontend (:3000)
```

---

## Core Architecture & Guarantees

- **Atomic Redis Queue Operations**: Panel dequeues (`callNext.lua`), result cascading (`recordResultCascade.lua`), coordinator overrides (`manualOverride.lua`), role/round reassignments (`reassignPanelRole.lua`), pause toggles (`togglePause.lua`), and front re-insertion (`unparkToFront.lua`) run inside single-threaded Redis Lua scripts, with compensating Redis rollbacks in `backend/src/services/action.service.ts` if PostgreSQL writes fail.
- **Anti-Repeat Candidate Filtering**: `callNext.lua` scans up to $k=10$ candidates from the front of `waiting:<role>:<round>` and skips anyone already recorded in `student:<studentId>:seenBy` for that interviewer.
- **PostgreSQL Partial Unique Indexes**: Enforced in SQL migrations to ensure at most one `'live'` drive (`Drive_driveStatus_live_idx`) and distinct uniqueness for round-specific (`WHERE "roundId" IS NOT NULL`) vs. all-rounds (`WHERE "roundId" IS NULL`) `InterviewerEligibility` rows.
- **Role-Scoped Access Control**:
  - `backend/src/middleware/auth.ts` and `action.service.ts` enforce role permissions and panel/student ownership.
  - `frontend/src/proxy.ts` verifies `mutex_token` cookies before rendering `/coordinator/*` and `/spc/*`.
  - `backend/src/socket/index.ts` scopes `student` `sync:full_state` payloads to their own `studentId` and strips student PII, notes, ratings, `currentStudentId`, and interviewer details from `readonly` display payloads.

---

## Portals & Workflows

- **Home (`/`)**: Entry links to Student Portal, Staff Login, Interviewer Portal, and Display Board.
- **Coordinator (`/coordinator`, `/coordinator/drive/[id]`)**:
  - Master Drive Management list and 7-step guided setup wizard (`Initialization`, `Role Provisioning`, `Rounds Setup`, `Panel Assignment`, CSV `Data Import`, visual `Assignments` with interviewer round exceptions, and `Launch`).
  - Reopening a `setup` drive reloads roles, rounds, panels, interviewers, eligibilities, and panel assignments (`GET /api/setup/drives`).
  - Supports additive live-drive modifications (`Live Additions`), ending a drive (auto-rejecting pending holds and triggering AI summaries), and viewing sorted results (`Results & Summaries`).
- **SPC (`/spc`)**: Holding room console for monitoring students and marking absences (`/api/actions/mark-absent`).
- **Interviewer (`/interviewer`)**: Call next candidate (`Call Next`), review prior-round feedback for the active candidate, submit `Reject` / `Hold` / `Pass` with two-step confirmation, resolve held candidates (`/api/interviewer/resolve-held/:studentId`), and pause/resume their panel.
- **Student (`/login`, `/student`)**: Track queue/interview status, assigned panel, hold reasons, aggregate stats (`/api/student/aggregate-stats`), and post-drive AI summaries.
- **Display Board (`/display`)**: Live holding room board backed by WebSocket updates *(currently requires `coordinator`, `readonly`, or `spc` auth in `frontend/src/app/display/page.tsx`)*.

---

## API Overview

| Prefix / Path | Access | Purpose |
| :--- | :--- | :--- |
| `GET /health` | Public | PostgreSQL & Redis connectivity check |
| `/api/auth/*` | Public / Token (`GET /me`) | Staff, student, and interviewer login (`POST /staff/login`, `/student/login`, `/interviewer/login`) |
| `/api/setup/*` | `coordinator` | Drives CRUD, roles/rounds/panels sync, CSV bulk import, interviewer assignments & eligibility, drive results |
| `/api/actions/*` | Role-scoped (`interviewer`, `coordinator`, `spc`) | `POST /callNext`, `/recordResult`, `/reassignPanelRole`, `/override`, `/mark-absent` |
| `/api/interviewer/*` | `interviewer` | `GET /current-student`, `POST /review`, `GET /pending-decisions`, `POST /resolve-held/:studentId`, `POST /toggle-pause` |
| `/api/student/*` | `student` | `GET /aggregate-stats` |

---

## Local Setup

> **Windows note**: Clone the repository into a standard local directory (outside `OneDrive`) so Docker BuildKit and Next.js builds do not encounter OneDrive Cloud Files reparse-point errors.

### Option A: Full-Stack Docker (Fastest Onboarding)

1. *(Optional)* Copy `.env.example` to `.env` if you want to set `GROQ_API_KEY` or customize `JWT_SECRET`:
   ```bash
   cp .env.example .env
   ```
2. Build and start PostgreSQL, Redis, Backend (`:3001`), and Frontend (`:3000`):
   ```bash
   docker compose up --build -d
   ```
   The backend container automatically applies Prisma migrations on startup.
3. Bootstrap default staff accounts (`coord@chitkara.edu.in` and `spc@chitkara.edu.in` / `password123`) and default drives (`Google Campus Drive` ended, `Microsoft Placement Drive` live, `Atlassian Campus Drive` setup) when empty:
   ```bash
   docker compose exec backend node prisma/seed.js
   ```
4. Open [http://localhost:3000](http://localhost:3000). To stop services cleanly, run `docker compose down`.

---

### Option B: Local Node Development (`npm run dev`)

### 1. Prerequisites

- Node.js 20+ (tested on Node 22)
- Docker Desktop (for PostgreSQL 15 & Redis 7)

### 2. Start Database & Redis

```bash
docker compose up -d postgres redis
```

### 3. Configure Environment Variables

Create `backend/.env`:

```env
DATABASE_URL=postgresql://root:password@localhost:5432/mutex
REDIS_URL=redis://localhost:6379
JWT_SECRET=replace-with-a-strong-random-secret
GROQ_API_KEY=your-groq-api-key
# Optional:
# GROQ_MODEL=openai/gpt-oss-120b
# FRONTEND_URL=http://localhost:3000
# PORT=3001
```

Create `frontend/.env.local` *(keeping `JWT_SECRET` identical to `backend/.env` so Next.js `src/proxy.ts` can verify cookies)*:

```env
JWT_SECRET=replace-with-a-strong-random-secret
NEXT_PUBLIC_API_URL=http://localhost:3001
```

### 4. Install, Migrate & Seed (`backend/`)

```bash
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
npx ts-node scripts/seed-e2e.ts
```

Default seeded data created by `backend/scripts/seed-e2e.ts` and `backend/prisma/seed.js` *(blocked automatically in `NODE_ENV=production`)*:

- **Default Drives**: `Google Campus Drive` (`ended` with sample reviews & AI summaries), `Microsoft Placement Drive` (`live` with Round 1/2 queues, active panels, hold/shortlist/reject/absent), and `Atlassian Campus Drive` (`setup`)
- **Coordinator**: `coord@chitkara.edu.in` / `password123`
- **SPC**: `spc@chitkara.edu.in` / `password123`
- **Live Interviewers**: `Interviewer A`, `Interviewer B`, `Meera Nair`, `Vikram Rao` / `password123`
- **Live Students**: `21BCS100`–`21BCS117` / `123456` *(Historical ended-drive students: `21BCS001`–`21BCS006` / `123456`; Setup drive: `22BCS201`–`22BCS204`)*

### 5. Run Backend & Frontend

```bash
# Terminal 1 (Backend on :3001)
cd backend
npm run dev

# Terminal 2 (Frontend on :3000)
cd frontend
npm install
npm run dev
```

---

## Testing & Verification

### Test Isolation Guard

Backend tests truncate database tables and flush Redis (`clearRedis()`). To protect dev data:

- [backend/jest.config.js](backend/jest.config.js) defaults `DATABASE_URL` to `mutex_test` and `REDIS_URL` to Redis DB `/15` in memory without modifying `.env`.
- [backend/tests/globalSetup.js](backend/tests/globalSetup.js) refuses to start Jest unless the database name ends with `_test` and `REDIS_URL` points to a non-zero DB index.
- `queueService.clearRedis()` throws if called when `NODE_ENV !== 'test'`.

### Backend Checks

Create and migrate `mutex_test` once, then run typecheck, build, and the 13-suite Jest test runner:

```bash
docker compose exec postgres psql -U root -d postgres -c "CREATE DATABASE mutex_test;"
cd backend
DATABASE_URL="postgresql://root:password@localhost:5432/mutex_test" npx prisma migrate deploy
npm run typecheck
npm run build
npm test
```

### Frontend & Playwright E2E Checks

```bash
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```

Playwright specs live in `frontend/tests/` *(require built or dev backend on `:3001` and frontend on `:3000`)*:

- Seeded specs (`hydration.spec.ts`, `critical-path.spec.ts`, `ui.spec.ts`) expect `backend/scripts/seed-e2e.ts`.
- Full workflow specs (`setup-landing.spec.ts`, `part5-walkthrough.spec.ts`, `capture-confirm.spec.ts`) reset state cleanly; `live-demo.spec.ts` runs headed with `slowMo`.
