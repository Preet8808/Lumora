# Lumora — Full Fix + Redesign Plan & Progress Tracker

> **How to use this file:** Tick the checkboxes for a PR only after its gate passes, update the PR progress table, then add an entry to the Changelog at the bottom.
>
> **Status legend:** ✅ Completed · 🔄 In progress · ⏳ Pending · ⚠️ Needs decision / manual production action

- **Repo:** https://github.com/Preet8808/Lumora.git
- **Clone path:** `C:\Users\ADMIN\AppData\Local\Temp\opencode\Lumora` (baseline commit `702428a`)
- **Stack:** Next.js 16 / React 19 / TypeScript / Tailwind v4 / Drizzle + Neon Postgres (PGlite locally)
- **Baseline verified:** `tsc` pass, `next build` pass, `npm run lint` fails (62 errors, 38 warnings)
- **Current branch:** `main` — PR1, PR2 and PR3 are all on `main` (PR2/PR3 merged into `fix/pr1-security`, then that branch merged into `main` as `8e56579`). From PR4 onward, commits go directly to `main` without pull requests. Repo-local git identity `Preet8808`.
- **Last updated:** 2026-12-28

---

## PR Progress Overview

**Overall: 3 / 7 PRs completed**

| PR | Scope | Status | Gate | Notes |
|---|---|---|---|---|
| **PR1** | Phase 1 — Critical security | ✅ **Completed** | SSRF/auth unit + API tests, manual abuse checks | 106 unit tests, 24 API security checks, 10/10 E2E pass, build/tsc pass. Lint improved 62 → 44 errors (touched files clean). **Committed** as the PR1 commit on `fix/pr1-security`. |
| **PR2** | Phases 2 + 3 — Authorization, data integrity, DB layer & migrations | ✅ **Completed** | Migration up/down on ephemeral PG, tenant-isolation tests | 123 unit tests (7 files), 29 API security/data-integrity checks, 10/10 E2E (dev), build with zero env + tsc pass. Lint 44 → 3 errors (all PR2-touched files error-free). Decisions 2/3/5 recorded. Migration up/down verified on ephemeral PGlite (no local Postgres/Neon available). **Committed** as a separate PR2 commit on `fix/pr1-security`. |
| **PR3** | Phase 5 — Performance, pagination, search | ✅ **Completed** | Query-count sanity, pagination correctness tests | 141 unit tests (8 files, incl. 18 new pagination/query-count/search tests), 34 API security/perf checks, 11/11 E2E (dev), build with zero env + tsc pass. Lint 3 errors (pre-existing) / 21 warnings. Migration `0001_perf_indexes` up/down verified on ephemeral PGlite. **Committed** on `fix/pr3-performance` (stacked on PR2 `fix/pr1-security`). |
| **PR4** | Phases 4 + 6 — Metadata correctness, code quality, tests, CI | ⏳ Pending | CI green, lint 0 errors | — |
| **PR5** | Phase 7 — Neo-brutalist tokens + shared components + shell | ⏳ Pending | Screenshot checkpoint sign-off | Needs redesign micro-decisions + token approval. |
| **PR6** | Phase 7 — Page rollout (all routes) | ⏳ Pending | Route × theme screenshot matrix signed off | — |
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
- **Fake durations (PR2 → PR4):** extractor still returns placeholder durations (15/10/8/5) for some types; schema/API accept `null` and Phase 4 removes the placeholders (explicitly out of PR2 scope).

### Decisions tracker

| # | Decision | Status | Notes / recommendation |
|---|---|---|---|
| 1 | Reference picture received; remaining redesign micro-decisions at Phase 7 checkpoint | ⏳ Open until PR5 | Dark-theme derivation sign-off, mobile bottom-nav vs drawer, NEW-badge recency window (plan default N=7). |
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

## Phase 4 — Metadata correctness (P1, S-M) — PR4 — ⏳ Pending

- [ ] 1. Exact host matching (`hostname === "youtube.com" || endsWith(".youtube.com")`, same for GitHub/Reddit) — fix `domain.includes(...)` spoofs like `youtube.com.evil.com`.
- [ ] 2. YouTube: parse video IDs from `/watch`, `/shorts/`, `/live/`, `/embed/`, `youtu.be`; GitHub: only treat `/owner/repo` routes as repos; Reddit: `old.`/`www.` variants.
- [ ] 3. Durations: `null` when unknown (never fake 15/10/8); reading-time estimate labelled as estimate and excluded from "Quick Wins" unless known. Optional `GITHUB_TOKEN` env for API rate limits; handle 403 gracefully. *(PR2 note: extractor still emits placeholder durations 15/10/8/5; schema/API now accept `null` — remove placeholders here.)*

---

## Phase 5 — Performance, pagination, search (P1, M) — PR3 — ✅ Completed

- [x] 1. SQL-first filtering: `getItems` now builds an owner-scoped `WHERE` with `EXISTS` semi-joins on `item_tags`/`item_collections` (plus status/favorite/type/domain/in-progress/excludeStatuses/maxDuration/search) **before** `ORDER BY`/`LIMIT`/`OFFSET` via `buildItemConditions()`. `src/lib/pagination.ts`: `clampLimit` (1–100, default 25, search default 50), `normalizeOffset` (≥ 0; fixes `offset=0` falsy bug). Returns `{ items, total, limit, offset }` (`PaginatedItems`) with a `count(*)` query. `/api/items` returns `{ items, total, limit, offset, stats }` (kept `items`/`stats` keys), rejects negative/non-integer `offset` (400) and clamps `limit`; `inProgress=true` filter added. Deterministic secondary sort on `id`. All server pages (`inbox`, `favorites`, `archive`, `continue`, `collections/[id]`) pass page metadata to `InboxClient`, which now paginates via `/api/items` (type/sort also server-backed) with Previous/Next controls and `Showing X–Y of N`.
- [x] 2. `getStats`: single SQL aggregate query (`count(*) filter (where …)` + scalar subqueries for user's tags/collections) — exactly 1 statement, no rows loaded.
- [x] 3. Dashboard: `DashboardService.getDashboardData()` fetches the user's library once (`getAllItemsWithDetails`, 3 queries) + `getStats` (1 query) and derives Recent / Continue / Quick Wins / Recommendations in memory (`selectContinueItems`, `selectQuickWins`, `scoreRecommendationItems`). `RecommendationService.getQuickWins` / `getContinueConsuming` use SQL-filtered limited `getItems` pages (in-progress, exclude FINISHED/ARCHIVED, `duration` 1–15). `/api/dashboard` now also returns `recentItems`; dashboard page + API use `getDashboardData`.
- [x] 4. Search (`search.service.ts`): scoring/filtering/limit all run in SQL. Tokens are matched with parameterized `ILIKE` using escaped wildcards (`src/lib/search-utils.ts` `escapeLikePattern`/`toLikePattern`); source weights preserved (title +15, tag +10, collection +8, domain +6, note +5, description +3, summing per token) via `EXISTS` subqueries on owner-scoped tags/collections/notes; `ORDER BY score DESC, saved_at DESC` + `LIMIT` happen before hydration, then only the page's tags/collections/notes are fetched (constant 4 queries). `limit` clamped 1–100 (default 50). Note snippets extracted from the original note string (case preserved) around the first matching token. Tag/collection filters moved into SQL before `LIMIT` (were applied in memory after slicing). No `tsvector`/`pg_trgm` index added (PGlite lacks `pg_trgm`); ILIKE search stays owner-scoped and bounded by `LIMIT`.
- [x] 5. Batch inserts: `findOrCreateTagIdsByName` replaced the per-name select/insert loop with one case-insensitive lookup + one batch insert (+ one re-read only on a lost create race); `seed.ts` builds rows then batch-inserts `tags`, `collections`, `savedItems`, `itemTags`, `itemCollections`, `notes` once each (per-table) instead of per-row awaits; bulk actions already batched. Migration `drizzle/0001_perf_indexes.sql` (+ `down/0001_perf_indexes.down.sql`, journal + snapshot) adds composite indexes `saved_items_user_status_saved_idx (user_id, status, saved_at DESC)` and `saved_items_user_saved_idx (user_id, saved_at DESC)`; declarations added to `schema.ts`; migration tests cover 0001 down/re-up and legacy upgrade.
- [x] 6. Thumbnails via `next/image`: `src/lib/images.ts` exports the `REMOTE_IMAGE_PATTERNS` allowlist (Unsplash, YouTube `img.youtube.com`/`i.ytimg.com`, GitHub avatars/OG, Reddit preview/i.redd.it/redditmedia, Google `/s2/favicons`); `next.config.ts` wires it into `images.remotePatterns`. `src/components/ui/RemoteImage.tsx` renders allowlisted https URLs via `next/image` and falls back to a plain `<img>` for other hosts, swapping to a caller-provided fallback on load error. Replaced all 5 `<img>` sites: `SavedItemCard` (grid/list thumbnail + favicon), `DashboardClient`, `ItemDetailClient`, `QuickSaveModal`. CSP `img-src 'self' data: blob: https:` retained so non-allowlisted fallback thumbnails still render; allowlisted hosts are proxied same-origin through `/_next/image`.

---

## Phase 6 — Code quality, tests, CI (P1/P2, M) — interleaved, PR4 — ⏳ Pending

- [ ] 1. Remove all `any` in services/DB layer; fix `ThemeToggle` setState-in-effect lint error; clear unused imports — **lint must reach 0 errors** (current after PR1: 44 errors, 36 warnings; PR1 touched files clean).
- [ ] 2. Zod hardening: max lengths (title/description/note/tags), max array sizes (`itemIds` ≤100, tags ≤20), numeric validation for query params.
- [x] 3. *(Partially done in PR1)* Vitest test setup added (`npm test`, `npm run typecheck` scripts, 106 unit tests for SSRF/safe-fetch/rate-limit/API keys/env + `scripts/test-security.mjs` API checks).
- [ ] 3b. Remaining tests: extractor host parsing, ownership services, schemas; parameterize `BASE_URL` in E2E, mock/stub external metadata (no live GitHub/YouTube dependency), make idempotent with cleanup, guard cookie parsing. Optional Playwright smoke later.
- [ ] 4. CI (GitHub Actions): `npm ci` → lint → `tsc` → unit/integration (ephemeral Postgres or PGlite) → build.
- [ ] 5. Decide AI service stub: keep labelled-unimplemented boundary or delete — must not report "configured" without functioning.

---

## Phase 7 — Redesign: whole-app reskin, light+dark, separate desktop/mobile (M-L) — PR5/PR6 — ⏳ Pending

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

- [ ] Implement as Tailwind v4 `@theme` + CSS variables in `src/app/globals.css` (semantic tokens: `bg`, `surface`, `border`, `ink`, `muted`, `accent`, `shadow`, `success`, palette).
- [ ] Sweep all hardcoded `zinc-*`/`indigo-*`/hex classes to tokens; fix `src/app/layout.tsx` hardcoded dark body classes; keep `next-themes` toggle.
- [ ] Folder-tab accent colors cycle the palette deterministically per collection (replaces random tag colors in seed/create paths).

### 7.2 Shared primitives (restyle, same props/handlers) — ⏳ Pending

- [ ] Brutal card (2px border, radius, hard shadow, hover lift-by-shadow)
- [ ] Icon button (bordered square), primary button (yellow, black border/text), quick-save input group
- [ ] NEW badge (only items saved within N days, default N=7, real data)
- [ ] Folder-tab card for collections (colored tab + icon tile + "N links" meta + title)
- [ ] `StatusBadge`/`TagBadge` as bordered flat chips; `ProgressBar` as thick bordered track with yellow/green fill
- [ ] Dialogs (`QuickSaveModal`, `SearchCommandModal`, `KeyboardShortcutsModal`) with 2px border + 6px hard shadow

### 7.3 Desktop spec (≥1024px; 768–1023px = icon-only sidebar) — ⏳ Pending

- [ ] Left sidebar with 2px right border, yellow bordered logo tile, bordered nav rows, active item yellow fill + hard shadow, user/theme/logout at bottom
- [ ] Header: bordered search trigger (⌘K) + yellow `+` Quick Save + theme toggle + avatar
- [ ] Content max ~1200px; dashboard hero "Save now. Find anytime.", full-width quick-save row wired to metadata fetch + dialog, inbox banner (real count), "My Collections" folder-card grid (3–4 cols), Continue/Recent/Quick Wins grids (3 cols)
- [ ] Saved-item cards with colored type icon tile, NEW badge, progress bar, star/external-link buttons visible on focus/touch
- [ ] Landing (desktop): bordered hero, yellow CTAs, folder-card features; Login: centered bordered card with hard shadow

### 7.4 Mobile spec (<768px) — ⏳ Pending

- [ ] No sidebar: top bar with gear/settings left, inbox + search right
- [ ] H1 two lines left-aligned ~32px; quick-save row with `#` prefix input + paste button + yellow `+`; inbox banner; 2-col folder-tab collections; 1-col saved item list cards
- [ ] Bottom navigation decision at checkpoint: 4-item bordered bottom bar (Home, Inbox, Collections, Favorites) + yellow `+` — OR keep existing drawer; safe-area padding, 44px touch targets
- [ ] Landing/login mobile: single column, stacked bordered cards, full-width yellow CTAs

### 7.5 Rollout & verification — ⏳ Pending

- [ ] PR5a: tokens + primitives + shell (sidebar/header/mobile top bar) — **screenshot checkpoint: approve tokens on dashboard desktop + mobile, light + dark before page rollout**
- [ ] PR5b/PR6: pages in order landing → login → dashboard → inbox → item detail/dialogs → favorites/continue/archive → collections(+detail) → tags
- [ ] A11y: `focus-visible` rings, labelled inputs, AA contrast, decorative-vs-content alt text
- [ ] Assets: replace hotlinked Unsplash branding/demo images with local assets; item thumbnails via `next/image`
- [ ] Screenshot matrix: every route × {light, dark} × {1440px, 768px, 390px}; press-state and reduced-motion spot checks; no route/API/data-flow changes in redesign PRs

---

## Phase 8 — Docs & deploy (S) — PR7 — ⏳ Pending

- [x] *(Partial in PR1)* README env setup updated (Node ≥20.9, fail-fast `AUTH_SECRET` generation) and `.env.example` contains placeholders only.
- [ ] README: final docs for migration-based deploy, local-only seeding warning, remove prod demo credentials, extension API-key flow.
- [ ] Deploy: staging (Vercel + Neon) smoke test, rotate prod `AUTH_SECRET`, purge demo users, verify seed endpoint gone.
- [ ] Rollback note in runbook (migrations forward-only).

---

## Suggested PR sequence & gates

| PR | Contents | Gate | Status |
|---|---|---|---|
| PR1 | Phase 1 security | SSRF/auth unit+API tests, manual abuse checks | ✅ Completed |
| PR2 | Phases 2+3 (migrations, constraints, transactions, authz) | Migration up/down on ephemeral PG, tenant-isolation tests | ✅ Completed |
| PR3 | Phase 5 perf/pagination/search | Query-count sanity, pagination correctness tests | ✅ Completed |
| PR4 | Phases 4+6 (metadata, lint 0, tests, CI) | CI green, lint 0 errors | ⏳ Pending |
| PR5 | Phase 7 tokens + shared components + shell | Screenshot sign-off (checkpoint) | ⏳ Pending |
| PR6 | Phase 7 page rollout | Route×theme screenshot matrix signed off | ⏳ Pending |
| PR7 | Phase 8 docs/deploy | Staging smoke, secret rotation done | ⏳ Pending |

Backend PR1–PR2 first (security before cosmetics); redesign tokens can be approved in parallel but PR5+ merge after PR4 to avoid component/service conflicts. Each PR: `npm run lint && npx tsc --noEmit && npm run build && npm test` green before merge.

---

## Acceptance criteria

- [x] No hardcoded/fallback secrets; app refuses to start in prod without valid `AUTH_SECRET` *(code done + verified in PR1; prod secret rotation is a PR7 deploy task)*
- [x] Unauthenticated seed/demo access impossible in production; demo login dev-flagged only *(PR1; manual purge of existing prod demo users tracked in PR7)*
- [x] SSRF test suite: DNS-to-private, redirects-to-private, encoded IPs, IPv6, oversize bodies all blocked *(PR1: unit + API checks)*
- [x] `javascript:`/`data:` URLs rejected on all create paths; only http/https stored *(PR1)*
- [x] Cross-tenant tag/collection/item linking rejected; counts user-scoped; isolation tests pass *(PR2: `tenancy.test.ts` + `test-security.mjs` §9)*
- [x] Migrations committed; fresh DB boots from migrations alone; prod never falls back to PGlite silently *(PR2: `drizzle/0000_init.sql` + down SQL; fresh/legacy up-down-up tests on ephemeral PGlite; prod refuses to boot without `DATABASE_URL`, unreachable `DATABASE_URL` fails loudly. Real Neon migration application still pending deploy — PR7)*
- [x] Pagination correct under tag/collection filters; limits clamped; stats/search SQL-based *(PR3: `performance.test.ts` covers tag/collection filters before LIMIT, filtered totals, limit clamps 1–100, offset=0/negative/huge, deterministic tie order, single-query `getStats`, constant query counts 5 vs 50 items across `getItems`/`getStats`/`searchItems`/dashboard, case-preserving note snippets, wildcard escaping, batch tag creation; `test-security.mjs` §10 + `test-app.mjs` step 11 verify the HTTP API)*
- [ ] Lint 0 errors; CI green; no `error.message` leakage to clients *(PR1: no client `error.message` leakage done. PR2: lint 62 → 3 errors / 38 → 28 warnings; all PR2-touched files error-free; remaining 3 errors are pre-existing in `SearchCommandModal.tsx` + `ThemeToggle.tsx` → PR4; CI not set up yet → PR4)*
- [ ] Whole app reskinned to reference pic (neo-brutalist tokens, folder-tab cards, yellow primary) in light + dark, with separate desktop and mobile layouts per Phase 7.3/7.4, same routes/features, screenshot matrix (1440/768/390px) approved *(PR5/PR6)*
- [ ] README/env/deploy docs match reality; prod secret rotated, demo users purged *(PR1/PR2 updated README env + `.env.example` + migration workflow; final docs, prod secret rotation and demo purge in PR7)*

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
