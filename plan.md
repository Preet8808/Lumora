# Lumora — Full Fix + Redesign Plan & Progress Tracker

> **How to use this file:** Tick the checkboxes for a PR only after its gate passes, update the PR progress table, then add an entry to the Changelog at the bottom.
>
> **Status legend:** ✅ Completed · 🔄 In progress · ⏳ Pending · ⚠️ Needs decision / manual production action

- **Repo:** https://github.com/Preet8808/Lumora.git
- **Clone path:** `C:\Users\ADMIN\AppData\Local\Temp\opencode\Lumora` (baseline commit `702428a`)
- **Stack:** Next.js 16 / React 19 / TypeScript / Tailwind v4 / Drizzle + Neon Postgres (PGlite locally)
- **Baseline verified:** `tsc` pass, `next build` pass, `npm run lint` fails (62 errors, 38 warnings)
- **Current branch:** `fix/pr1-security`
- **Last updated:** 2026-12-26

---

## PR Progress Overview

**Overall: 1 / 7 PRs completed**

| PR | Scope | Status | Gate | Notes |
|---|---|---|---|---|
| **PR1** | Phase 1 — Critical security | ✅ **Completed** | SSRF/auth unit + API tests, manual abuse checks | 106 unit tests, 24 API security checks, 10/10 E2E pass, build/tsc pass. Lint improved 62 → 44 errors (touched files clean). **Uncommitted** — git identity not configured. |
| **PR2** | Phases 2 + 3 — Authorization, data integrity, DB layer & migrations | ⏳ Pending | Migration up/down on ephemeral PG, tenant-isolation tests | Needs decisions 2 (prod DB) and 3 (duplicate-save policy). |
| **PR3** | Phase 5 — Performance, pagination, search | ⏳ Pending | Query-count sanity, pagination correctness tests | — |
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

### Open decisions

| # | Decision | Status | Notes / recommendation |
|---|---|---|---|
| 1 | Reference picture received; remaining redesign micro-decisions at Phase 7 checkpoint | ⏳ Open until PR5 | Dark-theme derivation sign-off, mobile bottom-nav vs drawer, NEW-badge recency window (plan default N=7). |
| 2 | Production DB: keep Neon + `DATABASE_URL`, PGlite dev-only? | ⚠️ Needed for PR2 | Recommended: yes. |
| 3 | Duplicate-save policy on `(user_id, url)`: reject 409 vs return existing | ⚠️ Needed for PR2 | Recommended: return existing / update. |
| 4 | Rate limiting: in-memory (single instance only) vs hosted KV (Upstash) | ⏳ Open (PR1 used swappable in-memory limiter) | Hosted KV needed for serverless correctness. |
| 5 | GitHub stars/language: add columns and persist vs drop claimed feature | ⏳ Open (needed for PR2 migrations / Phase 4) | Recommended: persist. |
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

**Note for deploy:** real Postgres/Neon needs the new columns before PR1 code runs: `users.token_version INTEGER NOT NULL DEFAULT 0`, `api_keys.prefix`, `api_keys.last_used_at`, `api_keys.expires_at`. PGlite dev DB auto-ALTERs; proper Drizzle migrations land in PR2.

---

## Phase 2 — Authorization & data integrity (P0/P1, M) — PR2 (with Phase 3 migrations) — ⏳ Pending

- [ ] 1. **Ownership checks on every link:** validate `tagIds`/`collectionIds` belong to caller in `createItem`/`updateItem`; `bulkAddTag` must verify every `itemId` belongs to caller. Shared `assertOwned*` helpers in services.
- [ ] 2. **Fix cross-tenant counts:** `getUserTags`/`getUserCollections` count queries must join/filter by that user's items only.
- [ ] 3. **Transactions:** wrap create/update/bulk multi-writes in `db.transaction` (remove partial-write orphans).
- [ ] 4. **Constraints via migration:** unique `tags(user_id, lower(name))`; unique `notes(item_id)` (merge duplicates keeping latest, fix upsert); unique `saved_items(user_id, url)` per decision 3; pgEnum/check constraints for `status`, `type`, `progress 0–100`; decide unique collection name per user.
- [ ] 5. **Honest results:** deletes/bulk use `returning()` actual counts; 404 when nothing matched/deleted.
- [ ] 6. **Lifecycle invariants:** define status↔progress rules (e.g. FINISHED ⇒ progress=100; progress=100 ⇒ FINISHED prompt) and enforce in service + UI.

---

## Phase 3 — Database layer (P1, M) — PR2 foundation — ⏳ Pending

- [ ] 1. Typed DB client: remove `any` Proxy in `src/lib/db/index.ts`; singleton *promise* to prevent concurrent duplicate PGlite/pool creation; explicit pool config.
- [ ] 2. **No silent fallback in production:** invalid/unreachable `DATABASE_URL` must fail loudly; PGlite only when explicitly allowed (dev).
- [ ] 3. **Real migrations:** `drizzle-kit generate` initial migration, commit `drizzle/`; deploy with `drizzle-kit migrate`; remove hand-written `initTables` DDL duplication; add `db:generate`/`db:migrate` scripts.
- [ ] 4. `updated_at` via `$onUpdate`/trigger everywhere.
- [ ] 5. Add `stars`, `language` (+ optional `extra` JSONB) columns if decision 5 = persist; stop storing fake durations (see Phase 4).

---

## Phase 4 — Metadata correctness (P1, S-M) — PR4 — ⏳ Pending

- [ ] 1. Exact host matching (`hostname === "youtube.com" || endsWith(".youtube.com")`, same for GitHub/Reddit) — fix `domain.includes(...)` spoofs like `youtube.com.evil.com`.
- [ ] 2. YouTube: parse video IDs from `/watch`, `/shorts/`, `/live/`, `/embed/`, `youtu.be`; GitHub: only treat `/owner/repo` routes as repos; Reddit: `old.`/`www.` variants.
- [ ] 3. Durations: `null` when unknown (never fake 15/10/8); reading-time estimate labelled as estimate and excluded from "Quick Wins" unless known. Optional `GITHUB_TOKEN` env for API rate limits; handle 403 gracefully.

---

## Phase 5 — Performance, pagination, search (P1, M) — PR3 — ⏳ Pending

- [ ] 1. SQL-first filtering: join `item_tags`/`item_collections` in `getItems` *before* `LIMIT`; clamp `limit` 1–100 (default 25/50), validate `offset ≥ 0` (fix `offset=0` falsy bug); return `{ items, total, limit, offset }`.
- [ ] 2. `getStats`: single SQL `groupBy` count query instead of loading all rows.
- [ ] 3. Dashboard: fetch items once, derive Continue/QuickWins/Recommendations in memory, or per-section limited SQL queries — not 3× full-library scans.
- [ ] 4. Search: DB-level (Postgres FTS `tsvector` or indexed ILIKE) instead of loading all items+notes; clamp limit; preserve case in note snippets.
- [ ] 5. Batch inserts (tags/collections/bulk) instead of per-row await loops; composite indexes `(user_id, status, saved_at DESC)`, `(user_id, saved_at DESC)`.
- [ ] 6. Replace `<img>` thumbnails with `next/image` + `images.remotePatterns` allowlist (needs Phase 1 CSP coordination), keep graceful fallback.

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
| PR2 | Phases 2+3 (migrations, constraints, transactions, authz) | Migration up/down on ephemeral PG, tenant-isolation tests | ⏳ Pending |
| PR3 | Phase 5 perf/pagination/search | Query-count sanity, pagination correctness tests | ⏳ Pending |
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
- [ ] Cross-tenant tag/collection/item linking rejected; counts user-scoped; isolation tests pass *(PR2)*
- [ ] Migrations committed; fresh DB boots from migrations alone; prod never falls back to PGlite silently *(PR2)*
- [ ] Pagination correct under tag/collection filters; limits clamped; stats/search SQL-based *(PR3)*
- [ ] Lint 0 errors; CI green; no `error.message` leakage to clients *(PR1: no client `error.message` leakage done; lint currently 44 errors / 36 warnings and CI not set up yet — PR4)*
- [ ] Whole app reskinned to reference pic (neo-brutalist tokens, folder-tab cards, yellow primary) in light + dark, with separate desktop and mobile layouts per Phase 7.3/7.4, same routes/features, screenshot matrix (1440/768/390px) approved *(PR5/PR6)*
- [ ] README/env/deploy docs match reality; prod secret rotated, demo users purged *(PR7; README env + `.env.example` started in PR1)*

---

## Changelog

### PR1 — Phase 1 security — ✅ Completed (2026-12-26)

- Branch: `fix/pr1-security` (based on `main` @ `702428a`). **Not yet committed** — no git `user.name`/`user.email` configured in this repo.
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

### PR2 — Phases 2 + 3 — ⏳ Pending

_To be filled when completed._
