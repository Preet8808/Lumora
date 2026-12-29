# Lumora — Full Fix + Redesign Plan & Progress Tracker

> **How to use this file:** Tick the checkboxes for a PR only after its gate passes, update the PR progress table, then add an entry to the Changelog at the bottom.
>
> **Status legend:** ✅ Completed · 🔄 In progress · ⏳ Pending · ⚠️ Needs decision / manual production action

- **Repo:** https://github.com/Preet8808/Lumora.git
- **Clone path:** `C:\Users\ADMIN\AppData\Local\Temp\opencode\Lumora` (baseline commit `702428a`)
- **Stack:** Next.js 16 / React 19 / TypeScript / Tailwind v4 / Drizzle + Neon Postgres (PGlite locally)
- **Baseline verified:** `tsc` pass, `next build` pass, `npm run lint` fails (62 errors, 38 warnings)
- **Current branch:** `main` — PR1–PR6 are all on `main` (PR2/PR3 merged into `fix/pr1-security`, then that branch merged into `main` as `8e56579`). From PR4 onward, commits go directly to `main` without pull requests. Repo-local git identity `Preet8808`. PR5a (tokens, primitives, shell, dashboard) was approved by the user on 2026-12-28; PR6 (PR5b reskin of all remaining routes) is complete. PR7 (docs & deploy hardening) is next.
- **Last updated:** 2026-12-29

---

## PR Progress Overview

**Overall: 6 / 7 PRs completed (PR7 pending)**

| PR | Scope | Status | Gate | Notes |
|---|---|---|---|---|
| **PR1** | Phase 1 — Critical security | ✅ **Completed** | SSRF/auth unit + API tests, manual abuse checks | 106 unit tests, 24 API security checks, 10/10 E2E pass, build/tsc pass. Lint improved 62 → 44 errors (touched files clean). **Committed** as the PR1 commit on `fix/pr1-security`. |
| **PR2** | Phases 2 + 3 — Authorization, data integrity, DB layer & migrations | ✅ **Completed** | Migration up/down on ephemeral PG, tenant-isolation tests | 123 unit tests (7 files), 29 API security/data-integrity checks, 10/10 E2E (dev), build with zero env + tsc pass. Lint 44 → 3 errors (all PR2-touched files error-free). Decisions 2/3/5 recorded. Migration up/down verified on ephemeral PGlite (no local Postgres/Neon available). **Committed** as a separate PR2 commit on `fix/pr1-security`. |
| **PR3** | Phase 5 — Performance, pagination, search | ✅ **Completed** | Query-count sanity, pagination correctness tests | 141 unit tests (8 files, incl. 18 new pagination/query-count/search tests), 34 API security/perf checks, 11/11 E2E (dev), build with zero env + tsc pass. Lint 3 errors (pre-existing) / 21 warnings. Migration `0001_perf_indexes` up/down verified on ephemeral PGlite. **Committed** on `fix/pr3-performance` (stacked on PR2 `fix/pr1-security`). |
| **PR4** | Phases 4 + 6 — Metadata correctness, code quality, tests, CI | ✅ **Completed** | CI green, lint 0 errors | 237 unit/integration tests (13 files, +96), 38 API security/hardening checks, 11/11 E2E (dev, offline metadata), build with zero env + tsc pass, lint 0 errors / 0 warnings. Migration `0002_duration_estimate` up/down verified on ephemeral PGlite. GitHub Actions CI workflow added. **Committed directly on `main`** (no PR). |
| **PR5** | Phase 7 — Neo-brutalist tokens + shared components + shell | ✅ **Completed** (PR5a checkpoint approved 2026-12-28) | Screenshot checkpoint sign-off — **approved** | Tokens + primitives + shell (desktop sidebar/header, mobile top bar/profile sheet/bottom nav) + dashboard reskinned in light + dark. Dark-theme derivation, bottom-nav default and NEW window N=7 signed off. |
| **PR6** | Phase 7 — Page rollout (all routes) | ✅ **Completed** | Route × theme screenshot matrix — **72/72 shots clean** | PR5b reskinned landing, login, inbox/wrappers (favorites/continue/archive/collection detail), item detail, collections(+detail), tags, API keys. 72 route×viewport×theme captures (12 routes × 3 viewports × light/dark) all clean; 70/70 CDP interaction checks; test-app 11/11; test-security 38 checks; lint 0/0, tsc pass, env-free build pass, 14 files / 242 tests pass. **Committed directly on `main`** (no PR). CI run recorded below. |
| **PR7** | Phase 8 — Docs & deploy | ⏳ Pending | Staging smoke, secret rotation done | Includes manual prod actions (see Phase 8). |

---

## Decisions

### Recorded decisions (2026-12-26)

- Redesign scope: **whole app** (landing, login, shell, dashboard, inbox, item detail, dialogs, remaining pages)
- Themes: **light + dark toggle** retained (fix current hardcoded-dark bug)
- Layout: **reskin same layout/structure/routes** — no IA or route restructuring
- Visual direction: **neo-brutalist style of the reference pic received 2026-12-26** (`D:\Downloads\IMG_20261021_163004_290.jpg`) — applied **separately for desktop and mobile**: same tokens/language, different layouts per breakpoint (see Phase 7). Approximate hex values read from a photo, to be confirmed at the token-approval checkpoint.
- **Decision 2 (PR2, recommended default):** Production DB = PostgreSQL/Neon via `DATABASE_URL`; PGlite is local-dev only. `assertServerEnv()` (`src/lib/env.ts`) + `getDb()` + `runMigrations()` refuse production without `DATABASE_URL` (server exits at boot), and a bad/unreachable `DATABASE_URL` surfaces its error (no fallback).
- **Decision 3 (PR2, recommended default):** Duplicate save on `(user_id, url)` returns the **existing item untouched** — `200 { success: true, duplicate: true, item }` (201 for new items); never overwrites user-curated title/notes/tags/status/favorite.
- **Decision 5 (PR2, recommended default):** Persist GitHub `stars` + `language`: `saved_items.stars INTEGER`, `saved_items.language TEXT` (optional `extra` JSONB not added).
- **Collection naming (PR2):** collection names are unique per user, case-insensitively (`collections_user_name_unique(user_id, lower(name))`); duplicates return `409`.
- **Lifecycle rule (PR2):** `FINISHED ⇒ progress = 100`; setting `progress = 100` without an explicit status ⇒ `FINISHED`; lowering progress on a FINISHED item reopens it (`IN_PROGRESS` if > 0, else `WANT_TO_READ`); explicit non-FINISHED statuses are respected (e.g. `ARCHIVED` keeps progress 100).
- **Durations (resolved in PR4):** unknown durations are stored as `null` (the old 15/10/8/5 placeholders are gone). Article reading-time estimates (≥100 visible words at 200 wpm, clamped 1–60 min) are stored with `saved_items.duration_is_estimate = true`, shown with an `(est.)` label, and excluded from Quick Wins until the user sets an explicit duration. Migration `0002_duration_estimate.sql` adds the column.
- **AI service stub (PR4):** deleted `src/lib/services/ai.service.ts`; no AI provider is wired up, so README features/roadmap and `.env.example` no longer advertise AI keys or a "configured" service. Optional `GITHUB_TOKEN` (rate limits) and `METADATA_OFFLINE` (deterministic E2E) documented instead.

### Decisions tracker

| # | Decision | Status | Notes / recommendation |
|---|---|---|---|
| 1 | Reference picture received; remaining redesign micro-decisions at Phase 7 checkpoint | ✅ Approved (PR5a checkpoint signed off 2026-12-28) | Dark derivation = `:root` `#141412` bg / `#1E1E1B` surface with cream `#F4F1E6` border + shadow; mobile = top bar (gear sheet, inbox, search) + bottom bar (Home, Inbox, yellow `+`, Collections, Favorites); NEW window N=7 days (`NEW_ITEM_WINDOW_DAYS` in `src/lib/design.ts`, real `savedAt`, also drives collection `newCount`). |
| 2 | Production DB: keep Neon + `DATABASE_URL`, PGlite dev-only? | ✅ Decided in PR2 | Yes — enforced in `assertServerEnv()` / `getDb()` / `runMigrations()`; production startup exits without `DATABASE_URL`. |
| 3 | Duplicate-save policy on `(user_id, url)`: reject 409 vs return existing | ✅ Decided in PR2 | Return existing item untouched (`200`, `duplicate: true`); unique index `saved_items_user_url_unique`. |
| 4 | Rate limiting: in-memory (single instance only) vs hosted KV (Upstash) | ⏳ Open (PR1 used swappable in-memory limiter) | Hosted KV needed for serverless correctness. |
| 5 | GitHub stars/language: add columns and persist vs drop claimed feature | ✅ Decided in PR2 | Persist (`saved_items.stars`, `saved_items.language`); extractor values now stored by create + extension routes. |
| 6 | Demo accounts in production: remove entirely, seed only locally | ⏳ Recommended; code-side guard shipped in PR1 | Manual prod purge tracked in PR7. |

---

## Phase 0 — Baseline & workspace (S) — ✅ Done as part of PR1 setup

- [x] Clone repo locally; create feature branch instead of working on `main` (`fix/pr1-security` created).
- [x] Pin Node ≥20.9.0 in `package.json` `engines` (fixes README's wrong "18+").
- [x] Capture baseline: `tsc` pass, `next build` pass, `npm run lint` fail (62 errors, 38 warnings).
- [x] Add `.env.local` locally only (gitignored); never commit secrets.
- [ ] Capture screenshots of every route (desktop + mobile, dark/light) for redesign comparison — needed before PR5.
- [ ] Move clone to a permanent workspace/fork (currently in temp directory).

---

## Phase 1 — Critical security (P0, M-L) — PR1 — ✅ Completed

- [x] 1. **Fail-fast secrets:** removed hardcoded JWT fallback (`src/lib/auth/session.ts`); removed known secret from `.env.example`; added Zod-validated `src/lib/env.ts` requiring `AUTH_SECRET` ≥32 chars and rejecting known/placeholder values; `src/instrumentation.ts` refuses to boot with invalid/missing secret. README env setup updated.
- [x] 2. **Kill unauthenticated seeding:** deleted `POST /api/seed` route; guarded `seedDatabase()` against `NODE_ENV=production` (local `db:seed` CLI kept); removed auto-seed from login; demo quick-login buttons require `ENABLE_DEMO_LOGIN=true` and are always hidden in production; removed "Reset Demo Data" from header.
- [x] 3. **SSRF hardening:** async `isSafeUrl` resolves all A/AAAA DNS records and rejects private/loopback/link-local/reserved/multicast, encoded IPs, IPv4-mapped/NAT64/6to4/Teredo IPv6, internal hostnames, non-http(s), embedded credentials. Added `safe-fetch.ts`: manual redirects (max 3, re-validated every hop), timeout, 2 MB body cap (oversized rejected), HTML/text content-type check. Extractor uses it and strips non-http(s) thumbnail/favicon URLs.
- [x] 4. **URL scheme allowlist everywhere:** `POST /api/items`, `/api/metadata`, `/api/v1/extension/save` enforce `isSafeUrl`; `safeExternalUrl()` applied to all stored-link `href` render sites.
- [x] 5. **Rate limiting + password policy:** limits on login, register, metadata, items create, API-key create, extension save; per-account login lockout after 5 failures / 15 min (plus per-IP attempt cap) with generic "Invalid credentials" and dummy bcrypt compare; register password 10–72 chars; In-memory limiter (`src/lib/security/rate-limit.ts`, swappable for hosted KV).
- [x] 6. **Session hardening:** `getSession()` verifies user still exists in DB and checks `tokenVersion`; added `users.token_version` plumbing + `bumpTokenVersion()`; added `POST /api/auth/logout-all` + "Sign out of all devices" menu item; httpOnly + Secure (prod) + SameSite=Lax kept.
- [x] 7. **API keys done properly:** `lmr_` tokens stored as SHA-256 hash + short prefix only; expiry, `lastUsedAt`, save-only scope; create/list/revoke endpoints (`/api/api-keys`, `/api/api-keys/[id]`) + `/settings/api-keys` UI; CORS `OPTIONS` preflight; any `Authorization` header is treated as bearer auth only (invalid bearer never falls back to cookie).
- [x] 8. **Security headers** in `next.config.ts`: CSP (`default-src 'self'`, inline styles/scripts, `img-src 'self' data: blob: https:`, `frame-ancestors 'none'`, `object-src 'none'`), HSTS (production only), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `poweredByHeader: false`.
- [x] 9. **Error hygiene:** central helpers (`src/lib/api/http.ts`) return generic 500s + `Retry-After` on 429; removed `error.message` leaks in items/notes/collections/tags/extension/metadata routes; notes upsert returns 404 instead of throwing.
- [ ] ⚠️ **Manual production actions:** rotate production `AUTH_SECRET` (invalidates existing sessions), purge demo users, verify `/api/seed` gone on deploy — tracked in PR7.

**PR1 files/highlights:** `src/lib/env.ts`, `src/instrumentation.ts`, `src/lib/auth/session.ts`, `src/lib/security/{rate-limit,api-key}.ts`, `src/lib/metadata/{ssrf,safe-fetch}.ts`, `src/lib/api/http.ts`, `src/lib/services/api-keys.service.ts`, `src/app/api/api-keys/`, `src/app/api/auth/logout-all/`, `src/app/(app)/settings/api-keys/`, `next.config.ts`, `scripts/test-security.mjs`, Vitest setup (`vitest.config.mts`, 5 test files).

**Note for deploy:** real Postgres/Neon needs the PR1 columns (`users.token_version`, `api_keys.prefix`, `api_keys.last_used_at`, `api_keys.expires_at`). **Superseded in PR2:** `drizzle/0000_init.sql` adds them (and `saved_items.stars`/`language`) idempotently to existing databases; apply with `npm run db:migrate` before deploying.

---

## Phase 2 — Authorization & data integrity (P0/P1, M) — PR2 (with Phase 3 migrations) — ✅ Completed

- [x] 1. **Ownership checks on every link:** shared `assertOwnedItemIds` / `assertOwnedTagIds` / `assertOwnedCollectionIds` (`src/lib/services/ownership.ts`). `createItem` and `updateItem` validate every supplied `tagIds`/`collectionIds` inside the transaction; `bulkAddTag` requires the tag to be owned by the caller and every target item to belong to the caller (all-or-nothing, rollback on failure). Violations return 400 (tag/collection on item, item batch) or 404 (foreign tag on bulk addTag) with generic messages.
- [x] 2. **Fix cross-tenant counts:** `getUserTags` / `getUserCollections` / `getCollectionById` count only links whose `saved_items.user_id` equals the caller; detail/item views join tags/collections filtered by owner, so simulated legacy cross-tenant links never leak into counts or item details.
- [x] 3. **Transactions:** `createItem` (duplicate check, tag/collection ownership, item insert, link rows, note) and `updateItem` (ownership checks, lifecycle update, link replacement) run in `db.transaction`; failed validation rolls back with no partial rows.
- [x] 4. **Constraints via migration:** `saved_items_user_url_unique(user_id, url)`, `tags_user_name_unique(user_id, lower(name))`, `collections_user_name_unique(user_id, lower(name))`, `notes_item_unique(item_id)`, `api_keys_key_hash_unique(key_hash)`; CHECK constraints `saved_items_status_check` (enum values), `saved_items_type_check`, `saved_items_progress_check` (0–100), `saved_items_duration_check` (null or ≥0). Legacy migration normalizes invalid values and dedupes (tags/collections keep oldest + re-point link tables; notes keep latest `updated_at`; saved_items keep latest `updated_at` with link re-pointing; api_keys keep oldest). Notes upsert uses `onConflictDoUpdate` on `notes.item_id`; tag creation is idempotent case-insensitively, collection create/rename returns 409 on case-insensitive duplicates.
- [x] 5. **Honest results:** item/tag/collection deletes use `.returning()` and return `false` when nothing matched → routes return 404; bulk delete/status use actual `.returning()` counts (404 when 0 matched); bulk addTag reports actual newly linked count (idempotent 200 + `affectedCount`); `createTag` responds 201 created / 200 existing.
- [x] 6. **Lifecycle invariants:** `applyLifecycle()` in `items.service.ts` (unit-tested): `FINISHED ⇒ progress 100`; `progress=100` without explicit status ⇒ `FINISHED`; lowering progress on FINISHED reopens (`IN_PROGRESS`/`WANT_TO_READ`); explicit non-FINISHED status respected. Enforced on create (FINISHED starts at 100), PATCH, and bulk status; UI optimistic updates (`InboxClient`, `ItemDetailClient`, `QuickSaveModal` metadata) mirror the same rule.

---

## Phase 3 — Database layer (P1, M) — PR2 foundation — ✅ Completed

- [x] 1. **Typed DB client:** rewrote `src/lib/db/index.ts` — exports `DbClient = PgDatabase<PgQueryResultHKT, typeof schema>`, globalThis-cached singleton *promise* (`__lumoraDbPromise`, cleared on failure), explicit postgres-js pool options (`DATABASE_POOL_MAX` default 10, `DATABASE_IDLE_TIMEOUT` 20s, `DATABASE_CONNECT_TIMEOUT` 10s). Removed the untyped `any` Proxy and unused `initTables` DDL.
- [x] 2. **No silent fallback in production:** `DATABASE_URL` present → postgres-js only, errors surface (verified: unreachable URL → 500 generic + `ECONNREFUSED` server log, no PGlite fallback). Production without `DATABASE_URL` → `assertServerEnv()` exits at boot (`next start` verified exit 1) and `getDb()`/`runMigrations()` throw. Missing `DATABASE_URL` outside production → embedded PGlite at `PGLITE_DATA_DIR` or `.data/pglite`, auto-migrated. `npm run build` still passes with no `AUTH_SECRET`/`DATABASE_URL`.
- [x] 3. **Real migrations:** `drizzle.config.ts` + `drizzle-kit generate` produced `drizzle/0000_init.sql` + `meta/` (8 tables, indexes, FKs, CHECKs). Migration hand-hardened to be idempotent for fresh and legacy databases (includes PR1 columns, value normalization, dedupe + link re-pointing before unique indexes). Rollback SQL in `drizzle/down/0000_init.down.sql` (outside the journal). `runMigrations()` (`src/lib/db/migrate.ts`) uses postgres-js migrator with `DATABASE_URL`, else PGlite (dev only); CLI runners load `.env.local`/`.env`; `db:generate` and `db:migrate` scripts added, `db:push` removed; `db:seed` now migrates first. README + `.env.example` updated.
- [x] 4. **`updated_at`:** `$onUpdate(() => new Date())` added to `users.updatedAt`, `savedItems.updatedAt`, `collections.updatedAt`, `notes.updatedAt`; services that build explicit update payloads also set `updatedAt` explicitly; `notes` upsert updates `updatedAt`.
- [x] 5. **`stars` + `language`:** `saved_items.stars INTEGER` and `saved_items.language TEXT` added (schema + migration + seed sample values); `/api/items` create schema + `createItem` + extension save + `QuickSaveModal` now carry extractor `stars`/`language`. Optional `extra` JSONB not added. Fake extractor durations intentionally left for Phase 4 (see note above).

**PR2 files/highlights:** `src/lib/db/{schema.ts,index.ts,migrate.ts,migrate-runner.ts,load-env.ts,errors.ts,seed.ts,seed-runner.ts}`, `drizzle/{0000_init.sql,down/0000_init.down.sql,meta/*}`, `src/lib/services/{ownership.ts,errors.ts,items.service.ts,tags.service.ts,collections.service.ts,notes.service.ts,search.service.ts}`, `src/lib/api/http.ts` (`handleServiceError`), all `/api/items/*`, `/api/collections/*`, `/api/tags/*`, `/api/search`, `/api/dashboard`, `/api/v1/extension/save` routes, `src/lib/env.ts` (+ production `DATABASE_URL` check), UI lifecycle/dedupe handling (`InboxClient`, `ItemDetailClient`, `TagsClient`, `CollectionsClient`, `QuickSaveModal`), `src/lib/db/{migrations,test-utils}.test.ts`, `src/lib/services/tenancy.test.ts`, `scripts/test-app.mjs`, `scripts/test-security.mjs`.

**Note for deploy (PR2):** no local PostgreSQL/Docker/Neon was available, so the migration gate was verified on ephemeral in-memory PGlite (which executes the committed SQL): fresh up → re-run no-op → down → up, plus a legacy-schema upgrade fixture with duplicate tags/collections/notes/items/API-key hashes and invalid enum/progress/duration values. Apply `npm run db:migrate` to the real Neon/Postgres database before deploying this code (tracked with deploy smoke in PR7).

---

## Phase 4 — Metadata correctness (P1, S-M) — PR4 — ✅ Completed

- [x] 1. Exact host matching (`hostname === "youtube.com" || endsWith(".youtube.com")`, same for GitHub/Reddit) — `normalizeHostname` + `isHostOrSubdomain` + `classifyHost` in `src/lib/metadata/extractor.ts`; spoofs like `youtube.com.evil.com`, `notyoutube.com`, `github.com.evil.com` stay `other`.
- [x] 2. YouTube: parse video IDs from `/watch?v=`, `/shorts/`, `/live/`, `/embed/`, `youtu.be` (plus `/v/`/`/e/`; reserved IDs like `videoseries` rejected); GitHub: only `/owner/repo` routes (and subpaths/issues/tree) treated as repos, reserved top-level routes like `/settings/profile` and `/topics/react` fall back to page metadata; Reddit: `reddit.com`, `www.reddit.com`, `old.reddit.com` and other subdomains classified via exact host matching.
- [x] 3. Durations: `null` when unknown (no fake 15/10/8/5 for YouTube/GitHub/Reddit); article reading-time estimate only for ≥100 visible words, labelled `(est.)` in the UI via `durationIsEstimate`, and excluded from Quick Wins (SQL, in-memory selector, recommendation scoring) unless the user sets an explicit duration. Optional `GITHUB_TOKEN` sent as `Authorization: Bearer`; GitHub 403/429 logs rate-limit headers and degrades to deterministic repo fallback. `METADATA_OFFLINE=true` skips outbound enrichment for deterministic E2E; extension duplicate saves answer before metadata lookup.

---

## Phase 5 — Performance, pagination, search (P1, M) — PR3 — ✅ Completed

- [x] 1. SQL-first filtering: `getItems` now builds an owner-scoped `WHERE` with `EXISTS` semi-joins on `item_tags`/`item_collections` (plus status/favorite/type/domain/in-progress/excludeStatuses/maxDuration/search) **before** `ORDER BY`/`LIMIT`/`OFFSET` via `buildItemConditions()`. `src/lib/pagination.ts`: `clampLimit` (1–100, default 25, search default 50), `normalizeOffset` (≥ 0; fixes `offset=0` falsy bug). Returns `{ items, total, limit, offset }` (`PaginatedItems`) with a `count(*)` query. `/api/items` returns `{ items, total, limit, offset, stats }` (kept `items`/`stats` keys), rejects negative/non-integer `offset` (400) and clamps `limit`; `inProgress=true` filter added. Deterministic secondary sort on `id`. All server pages (`inbox`, `favorites`, `archive`, `continue`, `collections/[id]`) pass page metadata to `InboxClient`, which now paginates via `/api/items` (type/sort also server-backed) with Previous/Next controls and `Showing X–Y of N`.
- [x] 2. `getStats`: single SQL aggregate query (`count(*) filter (where …)` + scalar subqueries for user's tags/collections) — exactly 1 statement, no rows loaded.
- [x] 3. Dashboard: `DashboardService.getDashboardData()` fetches the user's library once (`getAllItemsWithDetails`, 3 queries) + `getStats` (1 query) and derives Recent / Continue / Quick Wins / Recommendations in memory (`selectContinueItems`, `selectQuickWins`, `scoreRecommendationItems`). `RecommendationService.getQuickWins` / `getContinueConsuming` use SQL-filtered limited `getItems` pages (in-progress, exclude FINISHED/ARCHIVED, `duration` 1–15). `/api/dashboard` now also returns `recentItems`; dashboard page + API use `getDashboardData`.
- [x] 4. Search (`search.service.ts`): scoring/filtering/limit all run in SQL. Tokens are matched with parameterized `ILIKE` using escaped wildcards (`src/lib/search-utils.ts` `escapeLikePattern`/`toLikePattern`); source weights preserved (title +15, tag +10, collection +8, domain +6, note +5, description +3, summing per token) via `EXISTS` subqueries on owner-scoped tags/collections/notes; `ORDER BY score DESC, saved_at DESC` + `LIMIT` happen before hydration, then only the page's tags/collections/notes are fetched (constant 4 queries). `limit` clamped 1–100 (default 50). Note snippets extracted from the original note string (case preserved) around the first matching token. Tag/collection filters moved into SQL before `LIMIT` (were applied in memory after slicing). No `tsvector`/`pg_trgm` index added (PGlite lacks `pg_trgm`); ILIKE search stays owner-scoped and bounded by `LIMIT`.
- [x] 5. Batch inserts: `findOrCreateTagIdsByName` replaced the per-name select/insert loop with one case-insensitive lookup + one batch insert (+ one re-read only on a lost create race); `seed.ts` builds rows then batch-inserts `tags`, `collections`, `savedItems`, `itemTags`, `itemCollections`, `notes` once each (per-table) instead of per-row awaits; bulk actions already batched. Migration `drizzle/0001_perf_indexes.sql` (+ `down/0001_perf_indexes.down.sql`, journal + snapshot) adds composite indexes `saved_items_user_status_saved_idx (user_id, status, saved_at DESC)` and `saved_items_user_saved_idx (user_id, saved_at DESC)`; declarations added to `schema.ts`; migration tests cover 0001 down/re-up and legacy upgrade.
- [x] 6. Thumbnails via `next/image`: `src/lib/images.ts` exports the `REMOTE_IMAGE_PATTERNS` allowlist (Unsplash, YouTube `img.youtube.com`/`i.ytimg.com`, GitHub avatars/OG, Reddit preview/i.redd.it/redditmedia, Google `/s2/favicons`); `next.config.ts` wires it into `images.remotePatterns`. `src/components/ui/RemoteImage.tsx` renders allowlisted https URLs via `next/image` and falls back to a plain `<img>` for other hosts, swapping to a caller-provided fallback on load error. Replaced all 5 `<img>` sites: `SavedItemCard` (grid/list thumbnail + favicon), `DashboardClient`, `ItemDetailClient`, `QuickSaveModal`. CSP `img-src 'self' data: blob: https:` retained so non-allowlisted fallback thumbnails still render; allowlisted hosts are proxied same-origin through `/_next/image`.

---

## Phase 6 — Code quality, tests, CI (P1/P2, M) — interleaved, PR4 — ✅ Completed

- [x] 1. Remove all `any` in services/DB layer (none remained; typed client/guards from PR2 retained); rewrote `ThemeToggle` with `useSyncExternalStore` + `resolvedTheme`; split `SearchCommandModal` into mount-on-open wrapper + `useCallback` content with stale-response guard; cleared unused imports across touched components/pages — **`npm run lint`: 0 errors / 0 warnings** (from 62/38 baseline).
- [x] 2. Zod hardening: centralized schemas in `src/lib/validation/schemas.ts` (all routes import them): max lengths for title/description/url/note/tag/collection/API-key/name/email/password; max arrays (`itemIds` ≤100, tags ≤20, link arrays ≤100); numeric validation for `limit`/`offset`/duration/stars/progress; hex colors; `durationIsEstimate` accepted on create.
- [x] 3. *(PR1)* Vitest test setup added (`npm test`, `npm run typecheck` scripts, 106 unit tests for SSRF/safe-fetch/rate-limit/API keys/env + `scripts/test-security.mjs` API checks).
- [x] 3b. Remaining tests added in PR4: `extractor.test.ts` (host matching, YouTube/GitHub/Reddit parsing, reading-time estimate, `GITHUB_TOKEN`, 403/429 fallback, offline mode), `ownership.test.ts` (PGlite tenant guards + dedupe), `schemas.test.ts` (limits/array caps/numeric queries), `recommendations.test.ts` (estimate exclusion in SQL/selectors/dashboard + flag clearing), `utils.test.ts` (`formatDuration` est. suffix); `migrations.test.ts` extended for 0002. E2E: `BASE_URL` parameterized, `METADATA_OFFLINE` + deterministic fallback (no live GitHub/YouTube dependency), try/finally cleanup of created resources, guarded cookie parsing, extension duplicate pre-check. Optional Playwright smoke deferred.
- [x] 4. CI (`.github/workflows/ci.yml`): Node 22, `npm ci` → `npm run lint` → `npm run typecheck` → `npm test` (Vitest + in-memory PGlite) → `npm run build` with no secrets/env required.
- [x] 5. AI service stub deleted (`src/lib/services/ai.service.ts`; no imports existed). README feature/roadmap text and `.env.example` now state no provider is wired up and document optional `GITHUB_TOKEN`/`METADATA_OFFLINE` instead.

---

## Phase 7 — Redesign: whole-app reskin, light+dark, separate desktop/mobile (M-L) — PR5/PR6 — ✅ Completed (PR5a approved 2026-12-28; PR6 landed 2026-12-29)

Design language from the reference pic (neo-brutalism). Same routes, features, handlers and overall structure — presentation differs per breakpoint.

### 7.1 Tokens extracted from the pic (confirm at checkpoint)

| Token | Light (from pic) | Dark (derived) |
|---|---|---|
| Canvas bg | warm white `#FFFEF8` | `#141412` |
| Surface/card | `#FFFFFF` | `#1E1E1B` |
| Ink/border | `#111111` (2px solid everywhere) | `#F4F1E6` border, `#F4F1E6` text |
| Hard shadow | `4px 4px 0 #111` (no blur), pressed state shrinks to 1–2px + translate | shadow color = border color |
| Primary accent | yellow `#FFCE2E` (`+` button, NEW badges) | same yellow, black text |
| Success/banner | green `#25C48B` icon tile on pale mint `#E3F6EE` banner | same green, dark-tinted banner `#173B2E` |
| Folder/tag palette | pink `#F0568A`, orange `#F2792F`, yellow `#FFCE2E`, blue `#2B62D9`, gray `#9BA1A6`, red `#E5484D` | same fills, black icons/text on them |
| Radius | cards 14–18px, inputs/buttons/icon-tiles 10–12px, badges 4–8px, pills full | same |
| Type | extrabold tight-leading sans headlines (Geist Sans 800, tracking-tight); card titles 15px semibold; meta 11–12px; NEW badge 9px bold | same |
| Motion | buttons/cards press down into their shadow; `prefers-reduced-motion` disables | same |

- [x] Implement as Tailwind v4 `@theme` + CSS variables in `src/app/globals.css` (semantic tokens: `bg`, `surface`, `border`, `ink`, `muted`, `accent`, `shadow`, `success`, palette). Light values on `.light`, dark on `:root`; hard shadows, radii, `.brutal-card`, `.btn-primary`/`.btn-secondary`, `.icon-btn`, `.field`, `.badge-new`, `.press`/`.lift`, `focus-visible` ring, reduced-motion.
- [x] Sweep all hardcoded `zinc-*`/`indigo-*`/hex classes to tokens; fix `src/app/layout.tsx` hardcoded dark body classes; keep `next-themes` toggle. — **PR5a:** root layout/body, shell, dashboard, `SavedItemCard`, primitives, dialogs, `CollectionsClient` color default. **PR6 (PR5b):** landing, login, inbox + wrappers (favorites/continue/archive/collection detail), item detail, collections(+detail), tags, API keys; grep confirms no remaining legacy `zinc-*`/`indigo-*`/`purple-*`/`emerald-*`/`amber-*`/`animate-in` classes in `src/**/*.tsx`.
- [x] Folder-tab accent colors cycle the palette deterministically per collection (replaces random tag colors in seed/create paths): `src/lib/design.ts` (`FOLDER_PALETTE`, `paletteColorAt`, `collectionColorForCount`, `tagColorForName`, `collectionAccent`, `tagAccent`, `typeAccent`, `isNewItem`) + `design.test.ts`; `createCollection` cycles by existing count, `createTag` hashes the name; seed uses palette colors + local `/demo/*.svg` thumbnails/avatars.

### 7.2 Shared primitives (restyle, same props/handlers) — ✅ PR5a

- [x] Brutal card (2px border, radius, hard shadow, hover lift-by-shadow): `.brutal-card` / `.lift`, `brutal-card` class on `SavedItemCard`, `EmptyState`, `CollectionFolderCard`, Continue cards, dialogs.
- [x] Icon button (bordered square), primary button (yellow, black border/text), quick-save input group: `.icon-btn`, `.btn-primary`/`.btn-secondary`, `QuickSaveBar` (`#` prefix, clipboard paste, yellow `+`, metadata fetch → prefilled dialog via `QuickSaveContext`), `ThemeToggle`.
- [x] NEW badge (only items saved within N days, default N=7, real data): `NewBadge` (`NEW` / `N NEW`), `isNewItem` for saved items, `newCount` SQL filter in `getUserCollections`/`getCollectionById`.
- [x] Folder-tab card for collections (colored tab + icon tile + "N links" meta + title): `CollectionFolderCard`.
- [x] `StatusBadge`/`TagBadge` as bordered flat chips; `ProgressBar` as thick bordered track with yellow/green fill.
- [x] Dialogs (`QuickSaveModal`, `SearchCommandModal`, `KeyboardShortcutsModal`) with 2px border + 6px hard shadow: `QuickSaveModal` accepts `initialUrl`/`initialMetadata` (mount-on-open state), `SearchCommandModal` restyled (same search/keys), `KeyboardShortcutsModal` restyled + Escape-to-close.

### 7.3 Desktop spec (≥1024px; 768–1023px = icon-only sidebar) — ✅ Completed (PR5a + PR6)

- [x] Left sidebar with 2px right border, yellow bordered logo tile, bordered nav rows, active item yellow fill + hard shadow, user/theme/logout at bottom; 256px at ≥1024px, 80px icon-only rail at 768–1023px (`AppSidebar`).
- [x] Header: greeting, bordered search trigger (⌘K), yellow `+` Quick Save, theme toggle, avatar dropdown (API keys, sign out, sign out all) (`AppHeader`, `hidden md:flex`).
- [x] Content max ~1200px; dashboard hero "Save now. Find anytime.", wide quick-save row wired to metadata fetch + dialog, inbox banner (real `stats.inbox` → `/inbox`), "My Collections" folder-card grid (2/3/4 cols), Continue/Recent/Quick Wins/Recommended grids (3 cols at xl).
- [x] Saved-item cards with colored type icon tile, NEW badge, progress bar, star/external-link/check/archive buttons visible on cards (32px bordered buttons) (`SavedItemCard` grid/list).
- [x] Landing (desktop): bordered hero, yellow CTAs, folder-card features; Login: centered bordered card with hard shadow *(PR6)*.

### 7.4 Mobile spec (<768px) — ✅ Completed (PR5a + PR6)

- [x] No sidebar: top bar with gear/settings left, inbox (+ count badge) + search right; gear opens a left profile sheet (nav, API keys, theme, shortcuts, sign out) (`MobileTopBar`).
- [x] H1 two lines left-aligned 32px; quick-save row with `#` prefix input + paste button + yellow `+`; inbox banner; 2-col folder-tab collections; 1-col saved item cards (`grid-cols-1 sm:grid-cols-2 xl:grid-cols-3`).
- [x] Bottom navigation: 4-item bordered bottom bar (Home, Inbox, Collections, Favorites) + raised yellow `+`, safe-area padding, ≥40px tiles/48px `+` (`MobileBottomNav`) — **implemented as default, pending checkpoint confirmation vs drawer**.
- [x] Landing/login mobile: single column, stacked bordered cards, full-width yellow CTAs *(PR6)*.

### 7.5 Rollout & verification — ✅ Completed (PR6)

- [x] PR5a: tokens + primitives + shell (sidebar/header/mobile top bar) — **screenshot checkpoint approved by the user 2026-12-28** — screenshots captured (1440 + 390 light & dark, 1024/768 light) + 22/22 CDP interaction checks, test-app 11/11, test-security 38 checks.
- [x] PR5b/PR6: pages in order landing → login → dashboard → inbox → item detail/dialogs → favorites/continue/archive → collections(+detail) → tags → API keys — all reskinned with the shared `PageHeader` (colored icon tiles, token borders, `shadow-brutal-xs` controls), wrapper pages (`favorites`/`continue`/`archive`/collection detail) pass `header` config into `InboxClient` instead of duplicating headers, collection delete button is a sibling of the folder-card link, tag actions stay visible on mobile and reveal on `focus-within` on desktop, bulk bar floats above the mobile bottom nav (`bottom-[calc(5.25rem+env(safe-area-inset-bottom))]`), and `ItemDetailClient` exposes an `sr-only` `<h1>` for the editable title.
- [x] A11y: `focus-visible` rings, labelled inputs, AA contrast, decorative-vs-content alt text — **PR5a:** global 3px focus-visible ring, labelled icon/paste/search/profile controls, `aria-current`, dialog `aria-modal`/labels, yellow/black and dark-mode contrast checked on dashboard. **PR6:** matrix audit verified a present `<h1>` on all 12 routes (incl. item detail `sr-only`), zero unnamed visible interactive controls, zero broken images, and zero horizontal overflow on every route × viewport × theme; interaction checks covered labelled auth/collection inputs, focus-within and mobile tag actions, `aria-expanded`/`role="menu"`/`role="toolbar"` states, Escape/backdrop closes, and reduced-motion collapsing on the landing CTA and collection dialog.
- [x] Assets: replace hotlinked Unsplash branding/demo images with local assets; item thumbnails via `next/image` — PR5a: 8 local SVG thumbnails + 2 avatars under `public/demo/`, seed + `RemoteImage` fallback (`isLocalImagePath`), allowlisted hosts still use `next/image`.
- [x] Screenshot matrix: every route × {light, dark} × {1440px, 768px, 390px}; press-state and reduced-motion spot checks; no route/API/data-flow changes in redesign PRs — **PR6:** 72 shots across landing, login, dashboard, inbox, item detail, favorites, continue, archive, collections, collection detail, tags, API keys × 3 viewports (1440×900, 768×1024, 390×844) × light/dark — **72/72 clean** (HTTP 200, correct theme class + exact canvas color, `<h1>`, no overflow/broken images/legacy classes/unnamed controls/console errors, shell checks: ≥1024px full sidebar, 768px 80px icon-only rail, 390px top bar + bottom nav without sidebar). Press-state, reduced-motion, and open-state/flow coverage via 70/70 CDP interaction checks; `scripts/test-app.mjs` 11/11 and `scripts/test-security.mjs` 38 checks passed on the reskinned app.

---

## Phase 8 — Docs & deploy (S) — PR7 — ⏳ Pending

- [x] *(Partial in PR1)* README env setup updated (Node ≥20.9, fail-fast `AUTH_SECRET` generation) and `.env.example` contains placeholders only.
- [ ] README: final docs for migration-based deploy, local-only seeding warning, remove prod demo credentials, extension API-key flow.
- [ ] Deploy: staging (Vercel + Neon) smoke test, rotate prod `AUTH_SECRET` + Neon password, purge demo users, verify seed endpoint gone. — **Done early (2026-12-28):** production Neon DB migrated in place (`npm run db:migrate`, 0000–0002) and live register/login/dashboard verified; still pending: secret rotation, demo-user purge, final smoke.
- [ ] Rollback note in runbook (migrations forward-only).

---

## Suggested PR sequence & gates

| PR | Contents | Gate | Status |
|---|---|---|---|
| PR1 | Phase 1 security | SSRF/auth unit+API tests, manual abuse checks | ✅ Completed |
| PR2 | Phases 2+3 (migrations, constraints, transactions, authz) | Migration up/down on ephemeral PG, tenant-isolation tests | ✅ Completed |
| PR3 | Phase 5 perf/pagination/search | Query-count sanity, pagination correctness tests | ✅ Completed |
| PR4 | Phases 4+6 (metadata, lint 0, tests, CI) | CI green, lint 0 errors | ✅ Completed |
| PR5 | Phase 7 tokens + shared components + shell | Screenshot sign-off (checkpoint) | ✅ Completed (approved 2026-12-28) |
| PR6 | Phase 7 page rollout | Route×theme screenshot matrix signed off | ✅ Completed |
| PR7 | Phase 8 docs/deploy | Staging smoke, secret rotation done | ⏳ Pending |

Backend PR1–PR2 first (security before cosmetics); redesign tokens can be approved in parallel but PR5+ merge after PR4 to avoid component/service conflicts. Each PR: `npm run lint && npx tsc --noEmit && npm run build && npm test` green before merge.

---

## Acceptance criteria

- [x] No hardcoded/fallback secrets; app refuses to start in prod without valid `AUTH_SECRET` *(code done + verified in PR1; prod secret rotation is a PR7 deploy task)*
- [x] Unauthenticated seed/demo access impossible in production; demo login dev-flagged only *(PR1; manual purge of existing prod demo users tracked in PR7)*
- [x] SSRF test suite: DNS-to-private, redirects-to-private, encoded IPs, IPv6, oversize bodies all blocked *(PR1: unit + API checks)*
- [x] `javascript:`/`data:` URLs rejected on all create paths; only http/https stored *(PR1)*
- [x] Cross-tenant tag/collection/item linking rejected; counts user-scoped; isolation tests pass *(PR2: `tenancy.test.ts` + `test-security.mjs` §9)*
- [x] Migrations committed; fresh DB boots from migrations alone; prod never falls back to PGlite silently *(PR2: `drizzle/0000_init.sql` + down SQL; fresh/legacy up-down-up tests on ephemeral PGlite; prod refuses to boot without `DATABASE_URL`, unreachable `DATABASE_URL` fails loudly. Production Neon DB migrated 2026-12-28: 0000–0002 applied in place to the legacy schema, live auth verified — see "Production hotfix" in Changelog)*
- [x] Pagination correct under tag/collection filters; limits clamped; stats/search SQL-based *(PR3: `performance.test.ts` covers tag/collection filters before LIMIT, filtered totals, limit clamps 1–100, offset=0/negative/huge, deterministic tie order, single-query `getStats`, constant query counts 5 vs 50 items across `getItems`/`getStats`/`searchItems`/dashboard, case-preserving note snippets, wildcard escaping, batch tag creation; `test-security.mjs` §10 + `test-app.mjs` step 11 verify the HTTP API)*
- [x] Lint 0 errors; CI green; no `error.message` leakage to clients *(PR1: no client `error.message` leakage done. PR2: lint 62 → 3 errors / 38 → 28 warnings. PR4: lint 0 errors / 0 warnings; `ThemeToggle` + `SearchCommandModal` refactored; GitHub Actions workflow added (`.github/workflows/ci.yml`), local gate green; no secret/env needed for build)*
- [x] Whole app reskinned to reference pic (neo-brutalist tokens, folder-tab cards, yellow primary) in light + dark, with separate desktop and mobile layouts per Phase 7.3/7.4, same routes/features, screenshot matrix (1440/768/390px) approved *(PR5/PR6 — PR5a: tokens, primitives, shell + dashboard; PR6: landing, login, inbox, item detail, favorites, continue, archive, collections(+detail), tags, API keys; 72/72 route×viewport×theme shots clean + 70/70 CDP interaction checks, no route/API/data-flow changes)*
- [ ] README/env/deploy docs match reality; prod secrets (`AUTH_SECRET`, Neon password) rotated, demo users purged *(PR1/PR2 updated README env + `.env.example` + migration workflow; final docs, prod secret rotation and demo purge in PR7)*

---

## Changelog

### PR1 — Phase 1 security — ✅ Completed (2026-12-26)

- Branch: `fix/pr1-security` (based on `main` @ `702428a`). Committed as the PR1 commit (repo-local git identity `Preet8808`).
- **Implementation:** fail-fast env (`src/lib/env.ts` + `src/instrumentation.ts`), seeding/demo lockdown, SSRF hardening (`ssrf.ts`, `safe-fetch.ts`, `extractor.ts`), URL scheme allowlist + safe link rendering, rate limiting + lockout + password policy, session DB verification + `tokenVersion` + logout-all, hashed API keys + settings UI, security headers, error hygiene.
- **Verification:**
  - `npx tsc --noEmit` ✅
  - `npm run build` ✅ (builds even without `AUTH_SECRET`; server exits with error when secret missing/short/placeholder — verified)
  - `npm test` ✅ 106 tests / 5 files (SSRF, safe-fetch, rate-limit, API keys, env)
  - `node scripts/test-security.mjs` ✅ 24 checks against production build (headers/HSTS, seed 404, lockout 429, Secure cookie, URL scheme/SSRF rejection, API-key lifecycle, bearer-no-cookie-fallback, logout-all token invalidation, demo buttons hidden)
  - `node scripts/test-app.mjs` ✅ 10/10 existing E2E tests (dev + prod)
  - `npm run lint`: 44 errors, 36 warnings (baseline 62/38); all PR1 touched/new files are lint-clean
- **Local setup:** `.env.local` created with generated `AUTH_SECRET` + `ENABLE_DEMO_LOGIN="true"` (gitignored); `.data/pglite` freshly seeded.
- **Caveats / follow-ups:** in-memory rate limiter is per instance (decision 4); DNS is re-resolved by `fetch` after validation (theoretical rebinding TOCTOU); register still returns 409 on duplicate emails (rate-limited); real Postgres needs new columns applied before deploy/PR2 migrations.

### PR2 — Phases 2 + 3 (authorization, data integrity, DB layer & migrations) — ✅ Completed (2026-12-26)

- Branch: `fix/pr1-security` — committed as a separate PR2 commit on top of the PR1 commit.
- **Decisions applied (recommended defaults, recorded above):** 2 = Neon/Postgres via `DATABASE_URL`, PGlite dev-only; 3 = duplicate save returns existing item untouched (`200`, `duplicate: true`); 5 = persist `stars`/`language`; collections unique per user case-insensitively (409 on duplicates).
- **Schema/migrations:** `src/lib/db/schema.ts` — typed `ItemStatus`/`ItemType` arrays, `stars`/`language` columns, `$onUpdate` on `updatedAt` columns, CHECK constraints (`status`, `type`, `progress` 0–100, `duration` null or ≥0), unique indexes (`saved_items_user_url_unique`, `tags_user_name_unique(user_id, lower(name))`, `collections_user_name_unique(user_id, lower(name))`, `notes_item_unique`, `api_keys_key_hash_unique`). `drizzle/0000_init.sql` is idempotent for fresh + legacy DBs (adds PR1/PR2 columns, normalizes invalid values, dedupes and re-points `item_tags`/`item_collections` before unique indexes); rollback in `drizzle/down/0000_init.down.sql`.
- **DB layer:** typed singleton-promise client (`DbClient`), postgres-js pool config via env, no fallback in prod (`assertServerEnv` exits at boot without `DATABASE_URL`; unreachable `DATABASE_URL` → logged `ECONNREFUSED` + generic 500), PGlite dev-only auto-migrated from `drizzle/`; `runMigrations()` + tsx runners that load `.env.local`; scripts `db:generate`, `db:migrate`, `db:seed` (migrates first); `db:push` removed; README + `.env.example` updated.
- **Services:** shared ownership guards (`ownership.ts`) used by create/update/bulkAddTag; transactions for create/update; creator-scoped tag/collection counts and detail hydration; duplicate-save policy with race-safe `onConflictDoNothing`; case-insensitive tag find/create and collection/rename conflict handling; notes `onConflictDoUpdate` on `item_id`; lifecycle invariants via `applyLifecycle()`; honest counts/404s via `.returning()`; typed `ServiceError` helpers (`ValidationError` 400, `NotFoundError` 404, `ConflictError` 409) mapped by `handleServiceError`; removed all `any` casts in touched services/routes and fixed pre-existing lint errors in `QuickSaveModal`/`InboxClient`.
- **Routes/UI:** Zod schemas for PATCH item, bulk, notes, tags, collections, search; 404 on nothing deleted/matched; 409 on duplicate collection/tag rename; 400 on cross-tenant tag/collection links; 200 duplicate vs 201 created on item create + extension save; UI optimistic lifecycle updates + duplicate tag/collection error display.
- **Verification:**
  - `npm test`: 7 files / **123 tests pass** (env incl. prod `DATABASE_URL`, SSRF, safe-fetch, rate-limit, API keys, migrations, tenancy/data-integrity).
  - Migrations on ephemeral PGlite: fresh up → re-run no-op → down (tables gone) → up; legacy upgrade fixture with duplicates + invalid status/type/progress/duration merges/re-points correctly and new constraints reject violations.
  - `npx tsc --noEmit`: pass. `npm run build`: pass **with `.env.local` temporarily removed** (no `AUTH_SECRET`/`DATABASE_URL`).
  - Production behavior: `next start` without `DATABASE_URL` → exit 1 with explicit config error; `next start` with unreachable `DATABASE_URL` → `POST /api/auth/login` returns generic 500, server logs `ECONNREFUSED` (no PGlite fallback).
  - `node scripts/test-app.mjs` (dev server): **10/10 pass** (updated extension step 9 to expect duplicate 200 + preserved seeded item/note; step 6 uses unique URL per run).
  - `node scripts/test-security.mjs` (dev server, `ENABLE_DEMO_LOGIN=false`): **29 checks pass** (24 PR1 checks + §9 PR2: duplicate save, tag idempotency/collection 409, lifecycle, note upsert, cross-tenant rejection, honest 404s).
  - `npm run db:seed` after wiping `.data/pglite`: migrations + seed pass. `npm run db:migrate`: pass (idempotent).
  - `npm run lint`: 3 errors / 28 warnings (from 44/36 after PR1; baseline 62/38). All PR2-touched/new files error-free; remaining errors are pre-existing React-compiler warnings-as-errors in `SearchCommandModal.tsx` and `ThemeToggle.tsx` (PR4 scope).
- **Caveats / follow-ups:** no real Postgres/Neon locally — initial migration must be applied to real production DB before deploy (PR2 gate verified on ephemeral PGlite executing the same SQL). Prod-mode API checks (`EXPECT_PRODUCTION=1` HSTS/Secure cookie) could not run against `next start` without a Postgres URL; HSTS/Secure logic unchanged from PR1. SQL-first tag/collection filtering, `getStats`/search/dashboard queries still in memory (Phase 5 / PR3). Extractor placeholder durations still present (Phase 4 / PR4). In-memory rate limiter unchanged (decision 4).

### PR3 — Phase 5 (performance, pagination, SQL search, dashboard, images) — ✅ Completed (2026-12-28)

- Branch: `fix/pr3-performance` (created from PR2 commit `e214323`; stacked on `fix/pr1-security` @ `f19b649` since PR2 merged there, while `origin/main` @ `e56d157` has PR1 only). Committed as a single PR3 commit.
- **Pagination & SQL-first listing:** `src/lib/pagination.ts` (`clampLimit` 1–100/default 25, `normalizeOffset` ≥ 0, `DEFAULT_SEARCH_LIMIT` 50); `getItems` returns `PaginatedItems { items, total, limit, offset }`, applies tag/collection filters as owner-scoped `EXISTS` semi-joins before `ORDER BY`/`LIMIT`/`OFFSET`, adds `inProgress`/`excludeStatuses`/`maxDuration`/`search` filters, `count(*)` total, deterministic tie-break on `id`; `attachItemDetails`/`getAllItemsWithDetails` extracted. `/api/items` keeps `items`/`stats` and adds `total`/`limit`/`offset` (+ `inProgress=true`), clamps `limit`, rejects negative/fractional `offset`. `InboxClient` now server-paginates (type filter + sort go through `/api/items`, Previous/Next + `Showing X–Y of N`); inbox/favorites/archive/continue/collections pages pass page metadata.
- **Aggregates & dashboard:** `getStats` is one aggregate SQL statement (conditional `count(*) filter` + scalar tag/collection counts). `DashboardService.getDashboardData()` fetches the library once + stats and derives Recent/Continue/Quick Wins/Recommendations in memory; `RecommendationService.getQuickWins`/`getContinueConsuming` use limited SQL-filtered `getItems`; `/api/dashboard` + dashboard page use `getDashboardData` and expose `recentItems`.
- **Search:** `searchItems` filters/scores/limits in SQL (parameterized `ILIKE` with escaped wildcards, same per-token weights, owner-scoped `EXISTS` for tags/collections/notes), hydrates only the returned page (tags, collections, notes), clamps `limit` 1–100 default 50, filters tag/collection before `LIMIT` in both query and no-query paths, and keeps original note casing in `matchSnippet` (`extractNoteSnippet`).
- **Batch writes & indexes:** `findOrCreateTagIdsByName` = 1 lookup + 1 batch insert (+ race re-read); seed batch-inserts each table once; migration `drizzle/0001_perf_indexes.sql` adds `saved_items_user_status_saved_idx (user_id, status, saved_at DESC)` and `saved_items_user_saved_idx (user_id, saved_at DESC)` with rollback `drizzle/down/0001_perf_indexes.down.sql` (+ `meta/_journal.json`, `meta/0001_snapshot.json`); `schema.ts` updated.
- **Images:** `src/lib/images.ts` allowlist (`REMOTE_IMAGE_PATTERNS`) shared with `next.config.ts` `images.remotePatterns`; `RemoteImage` component uses `next/image` for allowlisted https hosts with plain-`<img>` fallback for other hosts and icon fallback on error; replaced all `<img>` tags in `SavedItemCard`, `DashboardClient`, `ItemDetailClient`, `QuickSaveModal`. CSP `img-src` kept `https:` for non-allowlisted fallbacks.
- **Tests/scripts:** new `src/lib/services/performance.test.ts` (18 tests: pagination metadata/clamps/offset=0/negative/huge/tie determinism, tag+collection filters before LIMIT with multi-tag no-dup, status/favorite/type/domain/progress/search filters + sorting, single-query `getStats` + isolation, SQL search weights/limit clamps/case-preserving snippets/wildcard escaping/filter-before-LIMIT, query-count sanity 5 vs 50 items for `getItems`/`getStats`/`searchItems`/dashboard/quickWins/continue + tag batch create, dashboard derivation + pure selectors, pagination/search/image helpers); `migrations.test.ts` covers 0001 down/re-up + legacy upgrade; `tenancy.test.ts` updated to `{ items }`; `scripts/test-app.mjs` adds step 11 (pagination, clamps, tag filter, search limits, case-preserving snippet); `scripts/test-security.mjs` adds §10 (5 checks: paginated API shape/disjoint pages, clamps + negative offset 400 + huge offset, tag/collection filter before LIMIT, search cap + casing, dashboard shape) and makes the §8 demo-flag check aware of the `.env.local` `ENABLE_DEMO_LOGIN` value.
- **Verification:**
  - `npm test`: **8 files / 141 tests pass** (was 7 / 123).
  - `npx tsc --noEmit`: pass. `npm run build`: pass **with `.env.local` temporarily removed** (no `AUTH_SECRET`/`DATABASE_URL`).
  - Ephemeral PGlite migrations: fresh up (0000 + 0001) → 0001 down (drops only perf indexes, re-runnable) → 0000 down (all tables gone) → up again; legacy upgrade fixture gains both composite indexes.
  - `node scripts/test-app.mjs` (dev): **11/11 pass**. `node scripts/test-security.mjs` (dev, `ENABLE_DEMO_LOGIN=true`): **34 checks pass**. Authenticated SSR smoke of `/dashboard`, `/inbox`, `/favorites`, `/archive`, `/continue`, `/collections`, `/collections/[id]`, `/tags`, `/item/[id]`, `/settings/api-keys`: all 200 with pagination footer rendered.
  - `npm run db:seed` after wiping `.data/pglite`: migrations (incl. 0001) + batched seed pass.
  - `npm run lint`: 3 errors / 21 warnings (errors are the same pre-existing `SearchCommandModal.tsx` + `ThemeToggle.tsx` React-compiler issues; PR4 scope).
- **Caveats / follow-ups:** no real Neon/Postgres locally — `0001_perf_indexes.sql` must run via `npm run db:migrate` before/with deploy (PR7); search uses owner-scoped parameterized `ILIKE` (no `tsvector`/`pg_trgm` index because PGlite has no `pg_trgm`; fine at personal-library scale, FTS can be revisited if search volume grows); `RemoteImage` host allowlist is manual (`src/lib/images.ts`) so new thumbnail hosts fall back to plain `<img>` until added; next/image optimization of external hosts requires outbound network at runtime; in-memory rate limiter unchanged (decision 4); no real-browser visual check of `next/image` thumbnails (dev SSR + build verified only).
- **Merge note (2026-12-28):** PR #2 and PR #3 had been based on `fix/pr1-security` (which itself was branched from PR1's branch and merged to `main` at `e56d157`), so merging PR2/PR3 into `fix/pr1-security` left `main` without PR2/PR3. Resolved by merging `fix/pr1-security` (`7eb9d26`) into `main` as `8e56579` (tree identical to `7eb9d26`) and pushing `main`. Going forward: direct commits on `main`, no PRs.

### PR4 — Phases 4 + 6 (metadata correctness, code quality, tests, CI) — ✅ Completed (2026-12-28)

- Branch: `main` — committed directly (no PR, per workflow change recorded above): `a268aea` (PR4) + `9ee7988` (lockfile sync), plus this tracker update.
- **Metadata correctness (Phase 4):**
  - Rewrote `src/lib/metadata/extractor.ts` with exported `normalizeHostname`, `isHostOrSubdomain`, `classifyHost`/`HostKind`, `parseYouTubeVideoId`, `parseGitHubRepo`, `estimateReadingMinutes`: exact host/subdomain matching (fixes `domain.includes(...)` spoofs like `youtube.com.evil.com`); YouTube IDs from `/watch?v=`, `/shorts/`, `/live/`, `/embed/`, `/v/`, `/e/`, `youtu.be` (reserved IDs rejected); GitHub only `/owner/repo` routes (reserved top-level routes like `/settings/profile` and `/topics/react` are page metadata, not repos); Reddit `www.`/`old.`/other subdomains matched exactly.
  - Durations: YouTube/GitHub/Reddit always `duration: null, durationIsEstimate: false` (fake 15/10/8/5 removed); generic articles get a reading-time estimate only when visible body text (scripts/styles stripped) is ≥100 words at 200 wpm, clamped 1–60 min, with `durationIsEstimate: true`; otherwise `null`/`false`.
  - Schema/migration `0002_duration_estimate`: `saved_items.duration_is_estimate boolean NOT NULL DEFAULT false` (`drizzle/0002_duration_estimate.sql`, idempotent `ADD COLUMN IF NOT EXISTS`, rollback `drizzle/down/0002_duration_estimate.down.sql`, snapshot + journal idx 2). `createItem` only flags estimates when duration > 0; `updateItem` with an explicit duration clears the flag. Quick Wins excludes estimates in SQL (`buildItemConditions`), `selectQuickWins`, `scoreRecommendationItems`, and `DashboardService`.
  - UI: `formatDuration(durationMinutes, isEstimate = false)` appends `" (est.)"`; all call sites pass `item.durationIsEstimate`; Quick Save / item detail / card views display and edit estimate flag correctly.
  - GitHub API sends optional `GITHUB_TOKEN` as `Authorization: Bearer`; 403/429 logs rate-limit headers and returns deterministic `{owner}/{repo}` fallback metadata; oEmbed failures fall back to page scrape (forced type). `METADATA_OFFLINE=true` skips outbound enrichment for deterministic dev/E2E while still running SSRF validation. Extension route checks for an existing `(user, url)` item via `getItemByUrl` before any metadata fetch.
- **Code quality & tests (Phase 6):**
  - Lint: `npm run lint` now **0 errors / 0 warnings** (baseline 62/38). `ThemeToggle` uses `useSyncExternalStore` + `resolvedTheme` (no setState-in-effect); `SearchCommandModal` split into mount-on-open wrapper + memoized content with request-id stale-response guard; unused imports/vars cleared in touched components/pages.
  - Zod hardening: centralized `src/lib/validation/schemas.ts` (all route schemas refactored to import it; `notes.service.ts` re-exports `NOTE_MAX_LENGTH`). Limits include title ≤300, description ≤5000, URL ≤2048, note ≤10000, tag name ≤50 (≤20 tags per request, ≤20 tag links), collection name ≤100, API-key name ≤60, password 10–72, bulk `itemIds` ≤100, link arrays ≤100, hex colors, and integer/range checks for `duration`/`stars`/`progress`/`limit`/`offset`; numeric query params are coerced strictly and reject `abc`/`1.5`/`Infinity`.
  - AI service stub deleted (`src/lib/services/ai.service.ts`; no imports existed). README features/roadmap and `.env.example` updated (no AI provider claimed; `GITHUB_TOKEN` + `METADATA_OFFLINE` documented).
  - Unit/integration tests: 5 new files — `src/lib/metadata/extractor.test.ts`, `src/lib/services/ownership.test.ts`, `src/lib/services/recommendations.test.ts`, `src/lib/validation/schemas.test.ts`, `src/lib/utils.test.ts` — plus `src/lib/db/migrations.test.ts` extended for 0002 (fresh/legacy upgrade, idempotent up SQL, down/re-up cycle). Total **13 files / 237 tests pass** (was 8 / 141; +96).
  - E2E refactor: `scripts/test-app.mjs` (11 steps) and `scripts/test-security.mjs` (now 12 sections, 38 checks) both honor `BASE_URL`, guard session cookie parsing, track created items/tags/collections/API keys and delete them in `try/finally` cleanup; deterministic `METADATA_OFFLINE` mode means no live GitHub/YouTube dependency. `test-security.mjs` adds §11 PR4 checks (oversized title/tags/bulk arrays + malformed numeric queries → 400; unknown duration null + estimate flagged; Quick Wins excludes estimate; explicit duration clears flag and qualifies).
  - CI: `.github/workflows/ci.yml` — Ubuntu, Node 22 with npm cache, `npm ci` → `npm run lint` → `npm run typecheck` → `npm test` → `npm run build` (no secrets/env needed; tests use ephemeral PGlite). First push failed at `npm ci` because the old lockfile omitted Vite/Vitest's nested `esbuild@0.28.2` platform packages under npm 10; regenerated `package-lock.json` with npm 10 (`9ee7988`), after which the workflow passed green on GitHub Actions run **52242333222** (all steps ✓, 2m3s).
- **Verification:**
  - `npm run lint`: 0 errors / 0 warnings. `npx tsc --noEmit`: pass.
  - `npm test`: **13 files / 237 tests pass**.
  - `npm run build`: pass with `.env.local` temporarily removed (no `AUTH_SECRET`/`DATABASE_URL`).
  - Ephemeral PGlite migrations (`migrations.test.ts`): fresh up (0000+0001+0002) → 0002 up SQL idempotent → 0001 down (perf indexes only) → 0002 down (drops only estimate column, re-runnable) → 0000 down (no tables) → up again; legacy upgrade fixture sees `duration_is_estimate = false` on pre-existing rows and new constraints/indexes.
  - Wiped `.data/pglite` + `npm run db:seed`: migrations + seed pass with 0002.
  - Dev server (`METADATA_OFFLINE=true`): `node scripts/test-app.mjs` **11/11 pass**; `node scripts/test-security.mjs` **38 checks pass**; post-run demo state restored (8 items, 9 tags, 5 collections; Alice 1 item, 0 test tags). SSR route smoke: `/`, `/login` (unauth) 200; authenticated `/dashboard`, `/inbox`, `/continue`, `/favorites`, `/archive`, `/collections`, `/collections/[id]`, `/item/[id]`, `/tags`, `/settings/api-keys` all 200.
- **Caveats / follow-ups:** real Neon/Postgres still needs `npm run db:migrate` to apply 0002 (and 0001 if not yet applied) before deploy — tracked in PR7. Reading-time estimates are a 200-wpm heuristic on visible HTML text (English-centric; capped 60 min); no headless browser/Playwright screenshot check yet (optional, and visual redesign starts in PR5).

### PR5a — Phase 7 redesign part A (tokens, primitives, shell, dashboard checkpoint) — ✅ Approved (2026-12-28)

- Branch: `main` — single PR5a commit directly on `main` (no PR). PR5b/PR6 (remaining pages) was intentionally withheld until the user approved the checkpoint; user replied **"proceed"** on 2026-12-28, accepting the proposed defaults (dark-theme derivation, mobile bottom nav, NEW window N=7 days).
- **Design tokens (`src/app/globals.css`, Tailwind v4 `@theme inline`):** dark-first `:root` (`bg #141412`, `surface #1E1E1B`, `surface-2 #272722`, ink/border/shadow `#F4F1E6`, muted `#B8B4A6`, accent yellow `#FFCE2E` on `#111`, success `#25C48B` on `#173B2E`, danger `#FF8A8E`) + `.light` overrides (`bg #FFFEF8`, `surface #FFFFFF`, `surface-2 #F4F1E6`, ink/border/shadow `#111111`, muted `#5F5D55`, success-soft `#E3F6EE`, danger `#C0282D`, focus `#2B62D9`); palette pink/orange/yellow/blue/gray/red; radii 16/12/10/6px; hard shadows `shadow-brutal-xs/sm/(default)/lg/xl` = 2/3/4/6/8px; component classes `.brutal-card`, `.btn-primary`, `.btn-secondary`, `.icon-btn`, `.icon-btn-accent`, `.field`, `.badge-new`, `.press`, `.lift`, `.focus-ring-group`, `.selected-outline`, `.animate-dialog`, `.animate-sheet-in`; global 3px `:focus-visible` ring; reduced-motion disables press/lift transforms. `layout.tsx` body uses tokens (`bg-bg font-sans text-ink`); `next-themes` keeps dark default + class strategy.
- **Shared primitives / data:** `src/lib/design.ts` (+ `design.test.ts`): `FOLDER_PALETTE`, `paletteColorAt`, `collectionColorForCount`, `tagColorForName`, `collectionAccent`, `tagAccent`, `typeAccent`, `isNewItem`/`NEW_ITEM_WINDOW_DAYS = 7`; `collections.service.ts` cycles palette colors by existing count + SQL `newCount` (`savedAt >= now - 7d`) in `getUserCollections`/`getCollectionById`; `tags.service.ts` hashes names to palette; `CollectionsClient` stops hardcoding a collection color; seed uses palette colors + local assets and backdates some `savedAt` for a real NEW/lapsed mix (demo: 2 inbox, 3 continue, 4 favorites, 5 collections, 9 tags). New/restyled: `NewBadge`, `CollectionFolderCard`, `QuickSaveBar` (`#` prefix, clipboard paste, yellow `+`, `/api/metadata` fetch → prefilled `QuickSaveModal`), `StatusBadge`, `TagBadge`, `ProgressBar`, `EmptyState`, `ThemeToggle`, `SavedItemCard` (grid/list, colored type tile, NEW badge, progress, 32px bordered action buttons), `QuickSaveModal` (`initialUrl`/`initialMetadata` props), `SearchCommandModal`, `KeyboardShortcutsModal` (+ Escape close), `RemoteImage` (`isLocalImagePath` → plain `<img>` for local/non-allowlisted URLs); local demo SVGs under `public/demo/` (8 thumbnails + 2 avatars).
- **Shell:** `AppShell` (desktop sidebar + header, mobile top bar + bottom nav, `QuickSaveContext` providing `openQuickSave(seed?)`), `AppSidebar` (256px full sidebar at lg, 80px icon-only rail at md, yellow active item + hard shadow, user/theme/help/logout footer), `AppHeader` (greeting, search trigger, yellow `+`, `ThemeToggle`, avatar dropdown), `MobileTopBar` (opaque sticky bar: gear → left profile sheet with 7 nav links + API keys/theme/shortcuts/sign out; inbox count badge; search), `MobileBottomNav` (Home/Inbox/yellow `+`/Collections/Favorites, safe-area padding), `nav-items.ts`.
- **Dashboard:** `dashboard/page.tsx` + `DashboardClient.tsx` reskinned with server data + local `overrides` map (survives `router.refresh()`), hero "Save now. Find anytime.", quick-save row, inbox banner (real `stats.inbox`), "My Collections" folder-tab grid (2/3/4 cols), Continue / Recent / Quick Wins / Recommended sections using the existing `SavedItemCard`.
- **Verification:**
  - `npm run lint`: 0 errors / 0 warnings. `npx tsc --noEmit`: pass.
  - `npm run build`: pass with `.env.local` temporarily removed (no `AUTH_SECRET`/`DATABASE_URL`).
  - `npm test`: **14 files / 242 tests pass** (was 13 / 237; +`design.test.ts` 5 tests).
  - DB reseeded from scratch (`.data/pglite` wiped → `npm run db:migrate` → `npm run db:seed`).
  - Dev server (`METADATA_OFFLINE=true`): `node scripts/test-app.mjs` 11/11 pass; `node scripts/test-security.mjs` 38 checks pass.
  - Headless Chrome (CDP) screenshots of `/dashboard`: 1440×900 light + dark (full 4246px), 1024×820 light, 768×1024 light (80px icon-only rail, full 5550px), 390×844 light (sticky top bar, scroll segments y700/y1500/y2300/y3100) + dark (full 9731px); no horizontal overflow, no broken images, zero console errors/exceptions, correct `light`/`dark` html class, all 10 local demo assets 200 `image/svg+xml`. Interaction script: **22/22 checks pass** (theme toggle light↔dark + `localStorage`, quick-save bar → metadata → prefilled modal, header Save blank modal, Cancel/Escape close, search palette with results, account menu open/backdrop close, `?` shortcuts + Escape, mobile shell/top bar/bottom nav, gear profile sheet with 7 links, bottom-nav `+` modal, mobile search, 768px 80px icon-only rail, zero console errors). Open states captured: quick-save modal (desktop/mobile), search palette, account menu, shortcuts modal, mobile profile sheet.
  - CI: first run **52246981712** failed only on `migrations.test.ts` (PGlite migration DDL exceeding Vitest's 5s default timeout on the slower runner; 241/242 passed). Raised `testTimeout`/`hookTimeout` to 30s in `vitest.config.mts` (`89bffec`, commit `717d9ea` is the PR5a commit); CI run **52247412540** green (Lint, Typecheck, Tests, Build).
- **Caveats / follow-ups:** checkpoint sign-off pending before PR5b/PR6; remaining routes (landing, login, inbox, item detail, favorites, continue, archive, collections, collections/[id], tags, settings/api-keys) still use legacy styling; the Phase 7.1 sweep checkbox stays open until PR5b/PR6 completes. Next.js dev indicator (`nextjs-portal`) overlaps the shell footer in `next dev` only (removed for captures; absent in production build). Screenshot/interaction tooling lives outside the repo (`C:\Users\ADMIN\AppData\Local\Temp\opencode\shots-pr5a.mjs`, `interact-pr5a.mjs`; PNGs in `shots-pr5a/`).

### Production hotfix — Neon schema migrated (2026-12-28, during PR5a checkpoint)

- **Symptom:** on `https://savewithlumora.vercel.app/login`, "Create Account" returned `500 Internal server error`. Probing the live API showed `POST /api/auth/login` also returned 500 for any account, `/api/auth/me` returned 401 (getSession swallows DB errors) and `/dashboard` redirected to `/login` — all auth DB access was failing on the deployed build. The deployed app was current `main` (served PR5a `/demo/*.svg`).
- **Root cause:** Vercel auto-deployed PR1–PR5a to production, but the Neon DB still had the original pre-PR1 schema created without migrations: no `token_version` on `users`, no `stars`/`language` on `saved_items`, no `prefix`/`last_used_at`/`expires_at` on `api_keys`, no `duration_is_estimate`, and no Drizzle migrations table. Login (`select()` all user columns) and register (`insert ... returning()` all columns) failed with `column "token_version" does not exist`. Verified connectivity with postgres-js works with the `channel_binding=require` Neon URL.
- **Fix:** backed up all production tables (5 users, 12 items, 9 tags, 6 collections, 20 item_tags, 11 item_collections, 5 notes, 0 api_keys) to a local JSON copy, then ran `npm run db:migrate` against production `DATABASE_URL`; `0000_init.sql` upgraded the legacy schema in place and `0001`/`0002` applied. Post-migration row counts unchanged; backup and temp connection-string file deleted.
- **Live verification:** login probe for a missing account → `401 {"error":"Invalid credentials"}` (was 500); register throwaway account → `200 {success:true,...}` + session cookie; login → 200; `/api/auth/me` → 200 with user; `/api/dashboard` → 200; throwaway account deleted (users count back to 5). No redeploy was needed.
- **Follow-ups:** the Neon connection string was pasted into chat during diagnosis, so rotate the Neon `neondb_owner` password, update `DATABASE_URL` in Vercel env vars and redeploy (also rotate `AUTH_SECRET` in PR7). The app's Vercel `DATABASE_URL` did not need changing (postgres-js accepts `channel_binding=require`).

### PR6 — Phase 7 redesign part B (all remaining routes reskinned) — ✅ Completed (2026-12-29)

- Branch: `main` — single PR6 commit directly on `main` (no PR), following PR5a approval. No route, API, handler, or data-flow changes.
- **New shared component:** `src/components/ui/PageHeader.tsx` — page heading with colored icon tile + count pill + optional subtitle + actions/back-link slot, used across all reskinned routes to match the dashboard's `SectionHeader` language.
- **Reskinned pages / components:**
  - Landing (`src/app/page.tsx`): bordered hero, yellow CTAs, folder-card features, pricing/CTA sections on tokens, desktop + mobile single-column layouts.
  - Login (`src/app/login/LoginClient.tsx`): centered bordered card with hard shadow, labelled inputs, generic error alert, demo quick-login (dev flag), register toggle.
  - Inbox (`src/app/(app)/inbox/InboxClient.tsx`): now accepts a `header` config prop; reskinned filter/sort/view controls, count pill, bulk-selection cards, pagination, and reskinned empty state. `favorites`, `continue`, `archive`, and `collections/[id]` server wrappers pass `header` configs instead of rendering duplicate legacy headers.
  - Bulk actions (`src/components/items/BulkActionBar.tsx`): floating bordered bar with stacked tag menu above it (`#bulk-tag-menu`), backdrop/Escape close, offset above the mobile bottom nav (`bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6`).
  - Collections (`CollectionsClient.tsx`, `CollectionFolderCard.tsx`): folder-tab card with sibling delete button (never nested inside the link, so no invalid interactive nesting), create-collection dialog with labelled inputs and inline 409 duplicate error.
  - Item detail (`ItemDetailClient.tsx`): editable title/description/notes, status menu, tag add/remove, collection toggles, all on tokens; added `sr-only` `<h1>` so the page exposes a heading while the visible title remains an editable input.
  - Tags (`TagsClient.tsx`): inline rename (Enter saves, Escape cancels), create form with focused input + cancel, client-side search, actions visible on mobile (`sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100`).
  - API keys (`settings/api-keys/page.tsx` + `ApiKeysClient.tsx`): bordered form, one-time token panel with copy + `role="status"`, masked key list, revoke flow, empty state.
  - `src/lib/services/items.service.ts`: auto-created tags now derive their color via `tagColorForName` (consistent palette).
- **Verification:**
  - `npm run lint`: 0 errors / 0 warnings. `npx tsc --noEmit`: pass.
  - `npm run build`: pass with `.env.local` temporarily removed (no `AUTH_SECRET`/`DATABASE_URL`).
  - `npm test`: **14 files / 242 tests pass**.
  - Dev server (`METADATA_OFFLINE=true`, fresh seeded PGlite: 8 items, 9 tags, 5 collections): `node scripts/test-app.mjs` **11/11 pass**; `node scripts/test-security.mjs` **38 checks pass**.
  - **Screenshot matrix (CDP, headless Chrome):** 12 routes (`/`, `/login`, `/dashboard`, `/inbox`, `/item/[id]`, `/favorites`, `/continue`, `/archive`, `/collections`, `/collections/[id]`, `/tags`, `/settings/api-keys`) × 3 viewports (1440×900, 768×1024, 390×844) × {light, dark} = **72/72 shots clean**: HTTP 200, correct html theme class + exact body background (`rgb(255, 254, 248)` light / `rgb(20, 20, 18)` dark), `<h1>` on every route, no horizontal overflow, no broken images, zero console errors/exceptions, zero failed HTTP responses, no legacy `zinc-*`/`indigo-*`/`purple-*`/`emerald-*`/`amber-*`/`animate-in` classes, zero unnamed visible controls, and shell checks (1440 full sidebar ≥200px, 768 80px icon-only rail, 390 top bar + bottom nav and no sidebar).
  - **Interaction / open-state checks (CDP):** **70/70 pass** — fresh visitor lands on marketing page in default dark theme; reduced-motion collapses landing CTA transitions and collection-dialog animation; primary button press-state (`translate(2px, 2px)` + 1px shadow); header CTA → `/login`; login register toggle, generic invalid-credentials alert, demo quick-login → dashboard; theme toggle + `localStorage` persistence; inbox select → bulk bar count + outline, tag menu opens above bar with all 9 tags and closes via backdrop/trigger, clear selection, Select all, server-side type filter empty state, sort round-trip, list/grid view; tags focus-within opacity reveal, inline rename + Escape cancel, create-form focus + cancel, search filter + empty state, create + delete temp tag; collections 5 folder cards with sibling delete buttons, labelled create dialog + reduced-motion check, create temp collection, inline 409 duplicate error, delete temp collection, collection detail header/back pill + items; item detail data preserved, status menu 5 options with current highlighted, Save Note feedback, add/remove temp tag + cleanup, title blur autosave clean; API keys create → one-time token panel (list stores prefix/mask only), copy button → "Copied", revoke → empty state; mobile 390 inbox bulk bar + tag menu above bottom nav, tags actions opacity 1, collections 2-col grid + visible delete buttons, mobile create dialog within viewport, mobile item detail + status menu in viewport, mobile API keys; mobile landing full-width CTA. Desktop + mobile console clean across all interactions.
  - Open-state screenshots captured: login register/error, inbox bulk bar + tag menu (desktop + mobile), inbox list/filter empty, tags rename/create, collections create/duplicate (desktop + mobile), item status menu (desktop + mobile), item tag added, API keys created/empty, mobile tags/collections/item/landing.
  - Cleanup: temp tag/collection/API key removed; seed data restored (8 items, 9 tags, 5 collections, 0 API keys).
- **Caveats / follow-ups:** tooling lives outside the repo (`C:\Users\ADMIN\AppData\Local\Temp\opencode\shots-pr6.mjs`, `interact-pr6.mjs`; PNGs + `report.json` / `interact-report.json` in `shots-pr6/`). Landing "Read Architecture" button still points at the pre-existing `https://github.com` placeholder (left unchanged to preserve handlers). `TagsClient` links `/inbox?tagId=<id>` (legacy behavior; inbox doesn't filter by `tagId` — unchanged to preserve routes/handlers). Next.js dev indicator (`nextjs-portal`) removed only for captures; absent in production. CI run ID recorded below once the push check completes.
