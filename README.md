# Lumora — Save It For Later

> **A personal second-brain inbox for the internet.**  
> *Save anything. Organize automatically. Find it when you need it.*

[![Live Demo](https://img.shields.io/badge/Live%20Demo-savewithlumora.vercel.app-6366f1?style=for-the-badge&logo=vercel&logoColor=white)](https://savewithlumora.vercel.app)
[![Database](https://img.shields.io/badge/Database-Neon%20Postgres-00e599?style=for-the-badge&logo=postgresql&logoColor=white)](https://neon.tech)
[![Next.js 16](https://img.shields.io/badge/Framework-Next.js%2016-black?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org)

🌐 **Live Application:** [**https://savewithlumora.vercel.app**](https://savewithlumora.vercel.app)  
*Try it instantly without setup! Sign up for free or launch the 1-click seeded demo workspace directly from the login screen.*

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

### 🔌 9. Browser Extension Architecture Ready
- Dedicated endpoint `POST /api/v1/extension/save` supporting Bearer API tokens and browser session cookies for 1-click context menu saving.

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
After editing `src/lib/db/schema.ts`, generate a new migration with `npm run db:generate`. Rollback SQL for each migration lives in `drizzle/down/`.

Demo Accounts:
- **Primary Demo**: `demo@lumora.app` | Password: `password123` (Alex Chen)
- **Data Isolation Test**: `alice@lumora.app` | Password: `password123` (Alice Vance)

### 4. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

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
Set `METADATA_OFFLINE=true` on the server to skip outbound GitHub/YouTube/Reddit/HTML enrichment and return deterministic fallback metadata; SSRF validation still runs. Both scripts clean up the items, tags, collections, and API keys they create, so repeated runs stay idempotent.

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
* **Live Website:** [**https://savewithlumora.vercel.app**](https://savewithlumora.vercel.app)
* **Frontend / Serverless Runtime:** [Vercel](https://vercel.com) (Next.js 16 App Router)
* **Production Database:** [Neon PostgreSQL](https://neon.tech) (Serverless with built-in PgBouncer connection pooling)
* **Instant Demo Workspaces (Clickable on Login Screen):**
  * `demo@lumora.app` | Password: `password123` (Alex Chen — Pre-seeded library)
  * `alice@lumora.app` | Password: `password123` (Alice Vance — Isolation testing)

### Deploying Your Own Instance (Vercel + Neon)
1. Create a database on [Neon](https://neon.tech).
2. Copy your pooled connection string (`postgresql://username:password@ep-xyz-pooler.../neondb?sslmode=require`).
3. Apply the committed migrations to your database:
   ```bash
   $env:DATABASE_URL="your_neon_connection_string"
   npm run db:migrate
   # Local/dev only (refuses to run with NODE_ENV=production):
   # npm run db:seed
   ```
4. Deploy to Vercel:
   - Push repository to GitHub.
   - Import project into Vercel.
   - Configure Environment Variables:
     - `DATABASE_URL`: Your Neon connection string.
     - `AUTH_SECRET`: A secure 32+ character random string (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
     - `NEXT_PUBLIC_APP_URL`: Your Vercel domain (`https://savewithlumora.vercel.app`).
   - Click **Deploy**.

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
