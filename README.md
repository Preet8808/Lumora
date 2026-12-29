# Lumora — Save It For Later

> **A personal second-brain inbox for the internet.**  
> *Save anything. Organize automatically. Find it when you need it.*

[![Live Demo](https://img.shields.io/badge/Live%20Demo-savewithlumora.vercel.app-6366f1?style=for-the-badge&logo=vercel&logoColor=white)](https://savewithlumora.vercel.app)
[![Database](https://img.shields.io/badge/Database-Neon%20Postgres-00e599?style=for-the-badge&logo=postgresql&logoColor=white)](https://neon.tech)
[![Next.js 16](https://img.shields.io/badge/Framework-Next.js%2016-black?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org)

🌐 **Live Application:** [**https://savewithlumora.vercel.app**](https://savewithlumora.vercel.app)  
*Create a free account to start saving. Seeded demo accounts are intended for local development only (see [Getting Started](#-getting-started)); they are never seeded into or advertised in production.*

![Lumora Banner](https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1200&auto=format&fit=crop&q=80)

Lumora solves the universal problem of digital hoarding and tab overload. When discovering valuable YouTube deep-dives, GitHub repositories, system design articles, Reddit engineering threads, or documentation, users constantly lose them in browser tabs, bookmarks, or disconnected note apps.

Lumora allows you to save any URL from the internet in seconds, automatically extracts rich domain-specific metadata (thumbnails, channels, reading durations, repository stars), organizes items with minimal effort, tracks your reading/watching progress, and surfaces content when you actually have time to consume it.

---

## 🌟 Key Features

### ⚡ 1. Lightning Quick Save
- **Automatic Metadata Extraction**: Paste any link. Lumora detects the target domain and extracts:
  - **YouTube**: Video title, channel, high-res thumbnail (duration left unknown when the source does not expose it).
  - **GitHub**: Repository name, owner, description, language, stars count (optional `GITHUB_TOKEN` raises API rate limits; degrades gracefully when rate-limited).
  - **Reddit**: Discussion title, subreddit, author, preview thumbnail.
  - **Articles & Websites**: OpenGraph tags, Twitter cards, meta descriptions, author, favicons, and an explicitly labelled reading-time estimate for substantial articles.
- **SSRF Shield**: Safe URL validation blocking loopback, link-local, and private IP ranges (127.0.0.1, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, cloud metadata).
- **Graceful Fallbacks**: If scraping is restricted, instant manual entry fields ensure you are never blocked.

### 📥 2. Processing Inbox & Status Lifecycle
- **Inbox-First Philosophy**: Every newly saved link starts in `Inbox`.
- **Status Lifecycle**: `INBOX` ➔ `WANT_TO_READ` ➔ `IN_PROGRESS` ➔ `FINISHED` ➔ `ARCHIVED`.
- **Favorites**: Independent starring system.
- **1-Click Card Actions**: Change status, scrub progress, or star items directly from card view without opening the item.
- **Bulk Processing**: Multi-select cards to bulk-archive, bulk-tag, bulk-update status, or delete.

### 🎯 3. Workspace Dashboard
- **Continue Consuming**: Shows items you have started (e.g. YouTube video 68% watched) with an interactive progress slider and direct "Continue" launcher.
- **Recently Saved**: Displays newest arrivals in your inbox.
- **Quick Wins**: Surfaces short content with a known duration (under 15 minutes) for quick reading breaks. Reading-time estimates are excluded unless you confirm a duration.
- **Deterministic Recommendations**: Heuristic scoring engine based on recency, matching tags, and consumption progress.

### 🔍 4. Global ⌘K / Ctrl+K Command Palette
- Keyboard-first command palette searching across:
  - Titles
  - Descriptions
  - Domains
  - User Tags
  - Personal Notes
  - Collection names
- Filter chips for Content Types (Articles, YouTube, GitHub, Reddit) and Statuses.
- Keyboard navigation (<kbd>↑</kbd>, <kbd>↓</kbd>, <kbd>↵</kbd>, <kbd>esc</kbd>).

### 📝 5. Personal Notes & Progress Tracking
- **Searchable Notes**: Dedicated markdown notes on every saved item (e.g. key timestamp takeaways, code snippets).
- **Consumption Scrubber**: Visual and draggable progress bar tracking completion percentage.

### 📚 6. Collections & Tags
- Curate topics like *Backend Engineering*, *React Learning*, *System Design*, *AI Resources*.
- Items can belong to multiple collections and tags.

### ⌨️ 7. Keyboard Shortcuts Everywhere
- <kbd>⌘K</kbd> or <kbd>Ctrl+K</kbd> — Search library
- <kbd>N</kbd> — Quick Save URL
- <kbd>I</kbd> — Go to Inbox
- <kbd>F</kbd> — Go to Favorites
- <kbd>C</kbd> — Go to Collections
- <kbd>A</kbd> — Go to Archive
- <kbd>?</kbd> — Open keyboard shortcuts modal

### 🔒 8. Enterprise-Grade Multi-User Data Isolation
- Complete tenant data isolation at the database query level.
- Session-derived user identities. A user can never access or query another user's saved items, collections, notes, or tags.

### 🔌 9. Browser Extension API + API Keys
- Dedicated endpoint `POST /api/v1/extension/save` supporting Bearer API tokens (`lmr_…`) or same-origin browser session cookies for 1-click context menu saving.
- Self-service API keys at `/settings/api-keys` (shown once, stored as a SHA-256 hash + short prefix, optional 30/90/365-day expiry, revocable anytime). See [Extension API-Key Flow](#-extension-api-key-flow).

---

## 🏗 System Architecture

```
                               ┌───────────────────────────┐
                               │  Browser / Mobile Client  │
                               └─────────────┬─────────────┘
                                             │ HTTP / HTTPS
                                             ▼
                             ┌───────────────────────────────┐
                             │ Next.js 16 App Router (React) │
                             │ • Server Components & Actions │
                             │ • Jose JWT Secure Cookies     │
                             └───────┬───────────────┬───────┘
                                     │               │
                     ┌───────────────┘               └────────────────┐
                     ▼                                                ▼
         ┌───────────────────────┐                        ┌───────────────────────┐
         │ Metadata Service      │                        │ Database Engine       │
         │ • SSRF Filter         │                        │ • Drizzle ORM         │
         │ • YouTube / GitHub /  │                        │ • Neon / Supabase PG  │
         │   Reddit / Cheerio    │                        │ • PGlite Local Engine │
         └───────────────────────┘                        └───────────────────────┘
                     │                                                ▲
                     ▼                                                │
         ┌───────────────────────┐                        ┌───────────┴───────────┐
         │ Future AI Service     │                        │ Recommendation Engine │
         │ • LLM Summaries       │                        │ • Recency Scoring     │
         │ • Auto-Tagging        │                        │ • Tag Affinity        │
         │ • Semantic Search     │                        │ • Quick-Win Heuristic │
         └───────────────────────┘                        └───────────────────────┘
```

---

## 🛠 Tech Stack

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons, `next-themes` (Dark & Light theme support).
- **Backend**: Next.js Server Actions & API Route Handlers, Zod schema validation.
- **Database & ORM**: PostgreSQL with Drizzle ORM.
  - **Zero-Config Local Development**: Embedded PGlite in `.data/pglite` (requires zero local Postgres installation or credentials); schema is applied from the committed Drizzle migrations in `drizzle/`.
  - **Production**: PostgreSQL (Neon, Supabase, AWS RDS, or self-hosted) via `DATABASE_URL`. `DATABASE_URL` is required in production — the server refuses to start without it and never falls back to PGlite.
- **Authentication**: JWT session tokens signed with `jose` and stored in `httpOnly`, `sameSite: 'lax'` secure cookies with `bcryptjs` password hashing.
- **Metadata Extraction**: Cheerio HTML parser with domain-specific oEmbed/API handlers and SSRF IP blacklist filters.

---

## 🚀 Getting Started

### Prerequisites
- Node.js ≥20.9 (declared in `package.json` `engines`; tested on Node 22 and 26)
- npm or pnpm

### 1. Clone & Install
```bash
git clone https://github.com/Preet8808/Lumora.git
cd Lumora
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and set `AUTH_SECRET`:
```bash
cp .env.example .env.local
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# paste the generated value as AUTH_SECRET="..." in .env.local
```
Default settings in `.env.local`:
```env
AUTH_SECRET="<paste the generated 64-character hex string here>"
NEXT_PUBLIC_APP_URL="http://localhost:3000"

# Optional: Connect to any PostgreSQL instance (Neon / Supabase / Local):
# DATABASE_URL="postgresql://postgres:password@localhost:5432/lumora"
```
> `AUTH_SECRET` is required: the server refuses to start with a missing, short or placeholder secret, and never falls back to a hardcoded key.
*(Note: If `DATABASE_URL` is omitted in local development, Lumora automatically uses embedded PGlite in `.data/pglite/`, so you can run instantly without installing Postgres).*

### 3. Seed Realistic Demo Data
Populate realistic YouTube videos, GitHub repos, technical articles, tags, collections, and progress values (applies pending migrations first):
```bash
npm run db:seed
```
For an existing database without seeding demo data, apply migrations only:
```bash
npm run db:migrate
```
After editing `src/lib/db/schema.ts`, generate a new migration with `npm run db:generate`. See [docs/RUNBOOK.md](docs/RUNBOOK.md) for the forward-only migration policy and rollback/recovery procedure.

> ⚠️ **Local seeding only.** `npm run db:seed` creates demo accounts with well-known credentials and refuses to run when `NODE_ENV=production`. Never seed demo data into a production database.

Local development demo accounts (created by `npm run db:seed`):
- **Primary Demo**: `demo@lumora.app` | Password: `password123` (Alex Chen)
- **Data Isolation Test**: `alice@lumora.app` | Password: `password123` (Alice Vance)

The one-click demo quick-login buttons on `/login` are rendered only when running a non-production server with `ENABLE_DEMO_LOGIN="true"` set in `.env.local` (see `.env.example`). They are always disabled in production.

### 4. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔌 Extension API-Key Flow

The browser extension (and any script) authenticates with a per-user API key instead of sharing your session cookie.

1. **Create a key:** sign in and open **Settings → API keys** (`/settings/api-keys`, also reachable from the account menu / profile sheet). Give it a name (max 60 characters) and optionally an expiry (30, 90, or 365 days; unlimited by default).
2. **Copy it immediately:** the plaintext key is shown **once** in the one-time panel (prefix `lmr_`). Only its SHA-256 hash and a 12-character display prefix are stored, so a lost key cannot be recovered — revoke it and create a new one. A user can hold up to 20 active keys (max 20 creations/hour).
3. **Save a link:**
   ```bash
   curl -X POST "https://savewithlumora.vercel.app/api/v1/extension/save" \
     -H "Authorization: Bearer lmr_your_key_here" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://example.com/article","note":"Read later","tagNames":["reading"]}'
   ```
   - `201` — new item saved to **Inbox** with auto-extracted metadata (`{ success: true, duplicate: false, item }`).
   - `200` — URL already saved for this user; the existing item is returned **untouched** (`{ success: true, duplicate: true, item }`). Duplicate saves never overwrite curated titles, notes, tags, status, or favorites.
   - `400` — invalid URL, blocked/unsafe URL (SSRF policy), or schema failure.
   - `401` — missing/invalid/expired/revoked key (an `Authorization` header, when present, is the only accepted auth — it never falls back to a cookie).
   - `429` — rate limited (60 auth attempts/min per IP, 30 saves/min per user).
   - `OPTIONS` returns `204` with CORS headers so a browser-extension background worker can call it cross-origin.
4. **Session-cookie use:** requests without an `Authorization` header can use a same-origin browser session cookie instead (useful for quick in-browser tests). Bearer keys are required for extension/background contexts.
5. **Revoke:** click **Revoke** on `/settings/api-keys`; the key stops working immediately. `lastUsedAt` is updated when a key successfully authenticates.

---

## 🧪 Testing

Run the unit & integration suite (Vitest + in-memory PGlite, no external database required):
```bash
npm test
npm run typecheck
npm run lint
```
The production build must succeed without `AUTH_SECRET` or `DATABASE_URL`:
```bash
npm run build
```

End-to-end API checks run against a seeded server (local dev or deployed URL):
```bash
npm run db:seed
METADATA_OFFLINE=true npm run dev
# in another terminal:
BASE_URL=http://localhost:3000 node scripts/test-app.mjs
BASE_URL=http://localhost:3000 node scripts/test-security.mjs
```
Set `METADATA_OFFLINE=true` on the server to skip outbound GitHub/YouTube/Reddit/HTML enrichment and return deterministic fallback metadata; SSRF validation still runs. Both scripts clean up the items, tags, collections, and API keys they create, so repeated runs against a local seeded server stay idempotent. They create and delete data (and exercise lockout checks) — **do not run them against production**; use a local server or a disposable staging database.

`scripts/test-app.mjs` validates:
1. Landing page rendering
2. Authentication & JWT session cookie issuance
3. Dashboard heuristics (Continue, Quick Wins, Recommendations)
4. SSRF protection (loopback IP blocking)
5. Metadata extraction (GitHub; deterministic offline fallback or live enrichment)
6. Inbox creation & status lifecycle
7. Global ⌘K full-text search with match scoring
8. Progress scrubber updates
9. Browser extension API endpoint (duplicate-save handling)
10. Strict multi-user tenant data isolation
11. Pagination metadata, limit clamps, tag filters & capped search

`scripts/test-security.mjs` covers security headers, seed endpoint removal, login lockout, URL/SSRF validation, extension/API-key lifecycle, demo-flag gating, tenant isolation, pagination/search, validation hardening, duration estimates, and session revocation.

GitHub Actions (`.github/workflows/ci.yml`) runs `npm ci` → lint → typecheck → tests → build on every push to `main` and on pull requests.

---

## 🚢 Deployment

### 🟢 Live Production Instance
The application is deployed and accessible globally:
* **Live Website:** [**https://savewithlumora.vercel.app**](https://savewithlumora.vercel.app) — sign up with a real email to create your own workspace. Demo accounts are **not** available in production.
* **Frontend / Serverless Runtime:** [Vercel](https://vercel.com) (Next.js 16 App Router, auto-deploys every push to `main`).
* **Production Database:** [Neon PostgreSQL](https://neon.tech) (pooled connection via `DATABASE_URL`; schema upgraded in place with `npm run db:migrate` — migrations `0000`–`0002` applied 2026-12-28).
* **Operations:** see [docs/RUNBOOK.md](docs/RUNBOOK.md) for migration order, forward-only rollback policy, secret rotation, demo-account purge SQL, and the post-deploy smoke-test checklist.

### Deploying Your Own Instance (Vercel + Neon)
1. Create a database on [Neon](https://neon.tech).
2. Copy your pooled connection string (`postgresql://username:password@ep-xyz-pooler.../neondb?sslmode=require`). `postgres-js` accepts Neon URLs that include `channel_binding=require`.
3. **Apply the committed migrations before deploying the app** (migration-first; see [docs/RUNBOOK.md](docs/RUNBOOK.md)):
   ```powershell
   $env:DATABASE_URL="your_neon_connection_string"
   npm run db:migrate
   ```
   `npm run db:migrate` is the only database setup step required in production. **Never** run `npm run db:seed` against production — it creates well-known demo accounts and refuses to run when `NODE_ENV=production`.
4. Deploy to Vercel:
   - Push the repository to GitHub.
   - Import the project into Vercel.
   - Configure Environment Variables (Production):
     - `DATABASE_URL`: Your Neon connection string.
     - `AUTH_SECRET`: A secure 32+ character random string (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). The server refuses to boot with a missing, short, placeholder, or previously leaked value.
     - `NEXT_PUBLIC_APP_URL`: Your Vercel domain (`https://savewithlumora.vercel.app`).
     - Optional: `GITHUB_TOKEN` (raises GitHub API rate limits for metadata extraction).
     - Do **not** set `ENABLE_DEMO_LOGIN` or `ALLOW_DEMO_SEED` in production.
   - Click **Deploy**. Subsequent pushes to `main` auto-deploy; GitHub Actions CI runs lint, typecheck, tests, and an env-free build on Node 22.
5. Run the [post-deploy smoke test](docs/RUNBOOK.md#post-deploy-smoke-test): public pages return 200, `POST /api/seed` returns 404, bad logins return a generic 401 (never 500), unauthenticated APIs return 401, and `/login` contains no demo quick-login buttons.

### Migrations & rollback
Schema changes ship as ordered SQL files in `drizzle/` (`npm run db:generate` creates a new one; `npm run db:migrate` applies pending ones). Migrations are **forward-only**: never edit an applied migration in production, fix forward with a new migration, and prefer Vercel Instant Rollback for app rollbacks since migrations are additive/backward-compatible. Manual emergency down SQL lives in `drizzle/down/` (see [docs/RUNBOOK.md](docs/RUNBOOK.md) — `0000_init.down.sql` drops all tables, so restore a Neon branch/backup instead whenever possible).

---

## 🗺 Roadmap

- [x] MVP Core (Quick Save, Metadata Extractor, Inbox, Tags, Collections, Notes, Progress)
- [x] Global ⌘K Search with multi-field matching
- [x] Deterministic Recommendation Service
- [x] Browser Extension API (`/api/v1/extension/save`)
- [ ] Official Chrome & Firefox Extension companion
- [ ] AI Summary generation & automatic tag suggestions (not implemented; no provider is wired up)
- [ ] pgvector semantic search & "Ask My Library" RAG questions
- [ ] Offline PWA caching & mobile share sheet target

---

## 📄 License
MIT License. Created with ❤️ for internet explorers and lifelong learners.
