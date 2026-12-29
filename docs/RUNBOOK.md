# Lumora Production Runbook

Operational notes for the production deployment (Vercel + Neon PostgreSQL). Keep this file in sync with the migration folder and environment variables.

## Topology

- **App:** Vercel project auto-deploys every push to `main` (`https://savewithlumora.vercel.app`). CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and an env-free build on every push.
- **Database:** Neon PostgreSQL via `DATABASE_URL` (pooled connection string; `postgres-js` accepts `channel_binding=require` on the Neon URL). PGlite (`.data/pglite`) is local-development only — the server refuses to boot in production without `DATABASE_URL`.
- **Schema:** committed Drizzle SQL migrations in `drizzle/` (`0000_init`, `0001_perf_indexes`, `0002_duration_estimate`, …), applied with `npm run db:migrate`. Applied migrations are tracked by Drizzle in `drizzle.__drizzle_migrations`.

## Deploy order (migration-first)

Always apply migrations **before** the new app code receives traffic. Migrations are additive/backward-compatible so the previous deployment keeps working during the window.

1. **Back up / branch Neon.** Create a Neon branch (or `pg_dump`) before migrating so you can restore quickly.
2. **Apply pending migrations** with the production `DATABASE_URL` (existing process env wins over `.env.local`; the runner loads `.env.local`/`.env` for CLI convenience):
   ```powershell
   $env:DATABASE_URL="postgresql://...@ep-...neon.tech/neondb?sslmode=require"
   npm run db:migrate
   ```
   Confirm it reports `Migrations applied with postgres-js (...)`.
3. **Deploy the app:** push to `main` (Vercel auto-deploys) or promote the build in Vercel. Required env vars: `DATABASE_URL`, `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL`. Optional: `GITHUB_TOKEN` (raises GitHub API rate limits), `METADATA_OFFLINE` (local/E2E only), `PGLITE_DATA_DIR` (local only). Never set `ENABLE_DEMO_LOGIN` or `ALLOW_DEMO_SEED` in production.
4. **Run the post-deploy smoke test** below.

> Seeding (`npm run db:seed`) creates demo accounts with well-known passwords and is **local-only**. `seedDatabase()` refuses to run when `NODE_ENV=production` — do not bypass this guard in production. Use the public register flow (`POST /api/auth/register`) or the UI to create real accounts.

## Rollback policy

**Migrations are forward-only.**

- Never edit, reorder, or delete a migration that has already been applied to production. Fix mistakes by generating a new migration (`npm run db:generate`) and shipping it forward.
- **App rollback (preferred):** use Vercel Instant Rollback to the previous deployment. Because migrations are additive and backward-compatible, the previous app version keeps working against the migrated schema.
- **Emergency schema rollback:** take a fresh backup first, pause traffic, then apply the matching manual SQL from `drizzle/down/` in reverse order (e.g. `0002_duration_estimate.down.sql` → `0001_perf_indexes.down.sql` → `0000_init.down.sql`). These scripts are provided for manual recovery only; **`0000_init.down.sql` drops all tables and data**. Restoring the Neon branch/backup is usually safer than running down SQL.
- A deployed build that expects a column/index the database does not have will fail at query time (for example, missing `users.token_version` caused 500s on login before the 2026-12-28 production migration) — always migrate before deploying code that depends on new schema.

## Secret rotation

### `AUTH_SECRET`

1. Generate a new 64-character hex value locally:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Update `AUTH_SECRET` in Vercel → Project → Settings → Environment Variables (Production), then redeploy.
3. **Impact:** every existing session JWT signed with the old secret becomes invalid; users are signed out and must log in again. The app refuses to start with a missing, short, placeholder, or previously leaked secret (`src/lib/env.ts`).

### Neon `neondb_owner` password

1. In the Neon console, reset the password for the `neondb_owner` role.
2. Copy the new pooled connection string and update `DATABASE_URL` in Vercel (Production). Redeploy so serverless functions pick it up.
3. Verify connectivity: `GET /login` → 200, a login attempt for a missing account → `401 {"error":"Invalid credentials"}` (not 500), and `/api/dashboard` → `200` after signing in.
4. Never commit real connection strings or paste them into issues/chat. The temporary connection string file used during an incident should be deleted immediately after use.

## Demo account purge (production)

The production database originally contained demo accounts (`demo@lumora.app`, `alice@lumora.app`) with the well-known password `password123`. The app-side guards prevent demo seeding and hide demo quick-login buttons in production, but existing demo rows must be removed from the database itself.

Run in the Neon SQL editor (or `psql` with the production connection string):

```sql
-- Preview
SELECT id, email, name, created_at FROM users
WHERE lower(email) IN ('demo@lumora.app', 'alice@lumora.app');

-- Delete (child rows cascade via ON DELETE CASCADE on saved_items, tags,
-- collections, api_keys, item_tags, item_collections, notes)
DELETE FROM users
WHERE lower(email) IN ('demo@lumora.app', 'alice@lumora.app');

-- Verify: expect 0
SELECT count(*) FROM users
WHERE lower(email) IN ('demo@lumora.app', 'alice@lumora.app');
```

Notes:

- Deleting the demo users also removes their items, tags, collections, notes, and API keys (all foreign keys are `ON DELETE CASCADE`).
- If any other accounts were created only for testing, audit `SELECT id, email, name, created_at FROM users ORDER BY created_at;` and remove them explicitly.
- After purging, `POST /api/auth/login` with `demo@lumora.app` / `password123` must return `401` (or `429` once the login lockout is triggered), and the `/login` page must not render demo quick-login buttons.

## Post-deploy smoke test

Run against the production URL after every deploy (replace `$BASE` as needed):

```powershell
$BASE = "https://savewithlumora.vercel.app"

# 1. Public pages respond
(Invoke-WebRequest "$BASE/" -UseBasicParsing).StatusCode           # 200
(Invoke-WebRequest "$BASE/login" -UseBasicParsing).StatusCode      # 200

# 2. Seed endpoint is gone
try { Invoke-WebRequest "$BASE/api/seed" -Method Post -UseBasicParsing } catch { $_.Exception.Response.StatusCode.value__ }   # 404

# 3. Auth error hygiene (use a random email that does not exist)
$body = '{"email":"smoke-' + (Get-Random) + '@example.com","password":"wrong-password-123"}'
try {
  Invoke-WebRequest "$BASE/api/auth/login" -Method Post -ContentType "application/json" -Body $body -UseBasicParsing
} catch {
  $_.Exception.Response.StatusCode.value__   # 401
}

# 4. Unauthenticated API is rejected
try { Invoke-WebRequest "$BASE/api/auth/me" -UseBasicParsing } catch { $_.Exception.Response.StatusCode.value__ }  # 401
try { Invoke-WebRequest "$BASE/api/dashboard" -UseBasicParsing } catch { $_.Exception.Response.StatusCode.value__ } # 401

# 5. Demo login buttons absent in production HTML
((Invoke-WebRequest "$BASE/login" -UseBasicParsing).Content -match 'Alex Chen')   # False
```

Then, in a private browser window:

1. Register a throwaway account (or sign in with a real account) and confirm `/dashboard` loads with collections, inbox banner, and quick-save.
2. Visit `/inbox`, `/collections`, `/collections/[id]`, `/item/[id]`, `/tags`, `/favorites`, `/continue`, `/archive`, `/settings/api-keys` — all render the neo-brutalist design in light and dark themes at desktop and mobile widths.
3. Create and revoke an API key under `/settings/api-keys`; confirm the token is shown once and the list shows only the masked prefix.
4. Delete the throwaway account from Neon if one was created for the smoke test.

> `scripts/test-app.mjs` and `scripts/test-security.mjs` create and delete data. Run them against a local seeded server or a disposable staging database — not production.

## Incident notes

- **Production DB migrated 2026-12-28:** the legacy pre-migrations Neon schema was upgraded in place by `npm run db:migrate` (`0000`–`0002` applied). Row counts were verified unchanged before/after; live login/register/dashboard checks passed. See `plan.md` (Production hotfix) for the full timeline.
- **Connectivity:** `postgres-js` works with Neon URLs that include `channel_binding=require`; no connection-string rewrite is needed.
- **Rate limiting:** the current limiter is in-memory per serverless instance (login lockout, API limits). Hosted KV (e.g. Upstash) is an open decision in `plan.md` for stricter multi-instance enforcement.
