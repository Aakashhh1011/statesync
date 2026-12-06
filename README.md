# StateSync Web

**Problem Statement:** SNH-WD-01 — *Websites That Resume Themselves*  
> **"Don't just save where users were. Restore exactly what they were doing."**

StateSync is a local-first, cross-device workflow state synchronization and recovery platform. It captures live application state (active workspace, project, dashboards, widgets, unsaved notes, workflow stages, temporary calculations, open panels, checklist progress, and scroll offsets), persists changes immediately to IndexedDB via Dexie.js, queues offline mutations with exponential-backoff retry, and synchronizes versioned snapshots in real time across authenticated devices via Express, PostgreSQL (`JSONB` via Prisma), and Socket.IO.

---

## Key Capabilities

- **Local-First State Capture Engine:** Captures Zustand store mutations plus browser lifecycle events (`visibilitychange`, `pagehide`, `beforeunload`, `scroll`, `online`/`offline`), persisting immediately to IndexedDB (`Dexie`).
- **Real-Time Cross-Device Sync:** Authenticated Socket.IO channels with origin-device loop prevention and `idempotencyKey` deduplication.
- **Honest Offline Boundaries:** When Device A is offline, its unsynchronized edits remain strictly local to Device A's IndexedDB. Device B restores only the latest *server-confirmed* snapshot until Device A reconnects and flushes its queue.
- **3-Way Merge & Conflict Resolution:** Automatic field-level merging for independent changes, last-write-wins for explicitly designated non-critical UI fields (`scrollPosition`, `openPanels`, `activeTab`), and side-by-side manual resolution (`Keep A`, `Keep B`, or field-by-field/text merge) for overlapping critical edits. Losing versions are archived in `SyncEvent` history.
- **Workspace Recovery Experience:** Returning users receive a recovery modal (*"Welcome back! Your workspace is ready."*) summarizing the last active workspace, project, workflow stage, pending actions, and unsaved notes, with options to **Resume where I left off** or **Open a clean workspace**.
- **Interactive Live Demo Mode (`/demo`):** Side-by-side **Device A — Laptop** and **Device B — Tablet**, each backed by its own Dexie IndexedDB database, Zustand store, Socket.IO connection, and device ID against the live PostgreSQL backend, with a **Reset Demo** button.
- **PWA & Service Worker:** Offline app-shell caching (`client/public/sw.js`) and Background Sync trigger support.
- **Security:** JWT authentication, `bcrypt` password hashing, Helmet headers, CORS, rate limiting, Zod validation, server-side ownership checks on every endpoint, and recursive payload sanitization stripping sensitive keys (`password`, `token`, `secret`, `jwt`, `apiKey`) before snapshot persistence.

---

## Project Structure

```
StateSync/
├── client/                  # React + TypeScript + Vite + Tailwind CSS + Dexie + Zustand
│   ├── public/              # manifest.json, sw.js, icon.svg
│   └── src/
│       ├── components/      # UI primitives, RecoveryModal, WorkspaceEditorView
│       ├── db/              # StateSyncDexieDB (IndexedDB via Dexie)
│       ├── hooks/           # useStateCaptureEngine
│       ├── layouts/         # AppShell (sidebar, top bar, theme toggle)
│       ├── pages/           # All 12 application pages
│       ├── services/        # Typed REST API client
│       ├── store/           # authStore & workspaceStore factory
│       ├── sync/            # SyncEngine (queue, retry/backoff, Socket.IO)
│       └── tests/           # Vitest + React Testing Library + fake-indexeddb
├── server/                  # Node.js + Express + TypeScript + Socket.IO + Prisma
│   ├── prisma/              # schema.prisma, migrations & seed.ts
│   ├── src/
│   │   ├── config/          # Environment loader
│   │   ├── controllers/     # Auth, Workspaces, State, Devices, Conflicts, Recovery
│   │   ├── middleware/      # JWT auth & centralized error handler
│   │   ├── prisma/          # PrismaClient singleton
│   │   ├── routes/          # REST API routes
│   │   ├── services/        # Versioned sync & 3-way merge orchestration
│   │   ├── sockets/         # Socket.IO authentication & user/device rooms
│   │   └── utils/           # Zod schemas, merge engine, response envelope
│   └── tests/               # Vitest unit & Supertest API integration tests
├── shared/                  # Shared TypeScript DTOs & payload sanitization
│   └── types/
├── e2e/                     # Playwright end-to-end acceptance tests
├── docker-compose.yml       # Local PostgreSQL 16 container
└── .env.example             # Environment variable template
```

---

## Local Setup & Running

### Prerequisites
- Node.js 20+ and npm 10+
- Docker (for `docker compose up -d`) or local PostgreSQL 16+

### 1. Configure Environment Variables
```bash
cp .env.example .env
ln -sf ../.env server/.env
```
Edit `.env` with your PostgreSQL connection string and a strong `JWT_SECRET`.

### 2. Start PostgreSQL via Docker Compose
```bash
docker compose up -d
```

### 3. Install Dependencies, Run Migrations & Seed Demo User
```bash
npm install
npm run build --workspace=shared
npm run prisma:generate
cd server && npx prisma migrate deploy && cd ..
npm run seed
```

### 4. Start Development Servers from Root
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API & Socket.IO: `http://localhost:4000`

---

## Seeded Demo Credentials

Run `npm run seed` to provision the repeatable evaluation account:

- **Email:** `demo@statesync.dev`
- **Password:** `DemoPassword123!`
- **Quick Action:** On `/login`, click **"Use Seeded Demo Credentials"** and then **Sign In**.

---

## 2–3 Minute Live Judging Demo Script

1. **Sign In & Overview (0:00 – 0:25):**
   - Open `/login`, click **Use Seeded Demo Credentials**, and sign in.
   - If returning to an existing session, the **"Welcome back! Your workspace is ready."** recovery modal appears showing the exact project, workflow stage, and unsaved notes — click **Resume where I left off**.
2. **Workspace Editing & Local-First Offline Mode (0:25 – 1:00):**
   - In **Dashboard Editor** (`/editor`), toggle the top-bar **Online** pill to **Offline (Sim)**, edit the Notes scratchpad or add a dashboard, and observe the top-bar change to `1 Pending` while edits persist in IndexedDB.
   - Toggle **Offline (Sim)** back to **Online** — the queue flushes automatically and updates to `Workspace · Synced vN`.
3. **Side-by-Side Live Cross-Device Demo (1:00 – 2:15):**
   - Navigate to **Live Demo** (`/demo`), showing **Device A — Laptop** and **Device B — Tablet** side by side, each with its own IndexedDB, Zustand store, and Socket.IO connection.
   - Click **Step 2: Edit Device A** to rename the dashboard, update Revenue, add notes, open the Calculator panel, and advance workflow stage. Notice Device B updates live via Socket.IO.
   - Click **Step 3: Disconnect A** and type a note on Device A. Device A shows `Pending Local` while Device B displays the explicit warning that Device A has unsynchronized offline changes and continues showing only the server-confirmed version.
   - Click **Step 5: Restore B** to verify Device B reconstructs only the server-confirmed state, then click **Step 6: Reconnect A** — Device A flushes its queue and Device B updates in real time via Socket.IO with a success toast.
4. **Simultaneous-Edit Conflict & Convergence (2:15 – 2:50):**
   - Click **Step 8: Conflict Demo** to create overlapping edits on both devices before sync.
   - The conflict banner detects the exact conflicting fields; click **Merge Notes & Converge** (or inspect full side-by-side diffs in **Conflict Resolution** `/conflicts`). Both Device A and Device B converge on the exact identical version.
   - Click **Reset Demo** anytime to reset both IndexedDBs and start fresh.

---

## Running Tests

```bash
# Typecheck all workspaces
npm run typecheck

# Build shared, server, and client
npm run build

# Unit, merge engine, IndexedDB & API integration tests
npm test

# End-to-End Playwright test (runs all 12 routes + full offline/online/cross-device/conflict/recovery suite)
npm run test:e2e
```

---

## Deployment Steps

### 1. Hosted PostgreSQL
Provision a PostgreSQL 16 database on **Neon**, **Supabase**, or **Railway**, and copy the connection string (`DATABASE_URL`).

### 2. Backend (Render or Railway)
- **Root Directory:** repository root
- **Build Command:**
  ```bash
  npm install && npm run build --workspace=shared && npm run prisma:generate && npm run build --workspace=server
  ```
- **Start Command:**
  ```bash
  npm run start --workspace=server
  ```
  *(Runs `npx prisma migrate deploy && node dist/index.js` inside `server/`.)*
- **Required Environment Variables:**
  - `DATABASE_URL`
  - `PORT=4000` (Render injects `PORT` automatically)
  - `NODE_ENV=production`
  - `JWT_SECRET` (strong random 32+ char secret)
  - `JWT_EXPIRES_IN=7d`
  - `CLIENT_ORIGIN=https://your-frontend.vercel.app` (comma-separated if multiple origins)
  - `RATE_LIMIT_WINDOW_MS=900000`
  - `RATE_LIMIT_MAX=1000`

### 3. Frontend (Vercel)
- **Root Directory:** repository root (with [client/vercel.json](client/vercel.json) SPA rewrites)
- **Build Command:**
  ```bash
  npm run build --workspace=shared && npm run build --workspace=client
  ```
- **Output Directory:** `client/dist`
- **Required Environment Variables:**
  - `VITE_API_URL=https://your-backend.onrender.com`
  - `VITE_SOCKET_URL=https://your-backend.onrender.com`
