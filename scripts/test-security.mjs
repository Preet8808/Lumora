import assert from "node:assert/strict";
import fs from "node:fs";

/**
 * PR1/PR2/PR3/PR4 security, data-integrity & metadata API checks. Run against a
 * locally seeded server:
 *   npm run db:seed
 *   METADATA_OFFLINE=true npm run dev   (or: npm run build && METADATA_OFFLINE=true npm start)
 *   BASE_URL=http://localhost:3000 node scripts/test-security.mjs
 *
 * Set EXPECT_PRODUCTION=1 when running against `next start` (NODE_ENV=production)
 * to also assert HSTS and the Secure cookie flag. Resources created by this
 * script (items, tags, collections, API keys) are deleted in a cleanup step so
 * repeated runs stay idempotent.
 */

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const EXPECT_PRODUCTION = process.env.EXPECT_PRODUCTION === "1";
const RUN_ID = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

const cleanup = { resources: [] };

/** Registers a created resource so cleanupRun() removes it even after failures. */
function track(kind, id, owner = "demo") {
  if (typeof id === "string" && id.length > 0) {
    cleanup.resources.push({ kind, id, owner });
  }
}

let passed = 0;
function ok(label) {
  passed += 1;
  console.log(`  ✅ ${label}`);
}

async function readJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { _raw: text };
  }
}

async function testHeaders() {
  console.log("\n1. Security headers");
  const res = await fetch(`${BASE_URL}/`, { redirect: "manual" });
  const csp = res.headers.get("content-security-policy") || "";

  assert.ok(csp.includes("default-src 'self'"), "CSP default-src missing");
  assert.ok(csp.includes("frame-ancestors 'none'"), "CSP frame-ancestors missing");
  assert.ok(csp.includes("object-src 'none'"), "CSP object-src missing");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.ok((res.headers.get("permissions-policy") || "").includes("camera=()"));
  assert.equal(res.headers.get("x-powered-by"), null, "X-Powered-By should be removed");
  ok("CSP, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy");

  const hsts = res.headers.get("strict-transport-security");
  if (EXPECT_PRODUCTION) {
    assert.ok(hsts && hsts.includes("max-age="), "HSTS missing in production");
    ok("HSTS present (production)");
  } else {
    console.log(`  ℹ️  HSTS in this mode: ${hsts ?? "absent (expected outside production)"}`);
  }
}

async function testSeedRemoved() {
  console.log("\n2. Unauthenticated seed endpoint removed");
  const res = await fetch(`${BASE_URL}/api/seed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.ok(res.status === 404 || res.status === 405, `Expected 404/405, got ${res.status}`);
  ok(`POST /api/seed -> ${res.status}`);
}

async function testLoginAndCookie() {
  console.log("\n3. Login lockout + generic errors");
  const lockEmail = `nobody-${RUN_ID}@example.com`;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: lockEmail, password: "wrong-password-123" }),
    });
    const data = await readJson(res);
    assert.equal(res.status, 401, `Attempt ${attempt} should be 401, got ${res.status}`);
    assert.equal(data.error, "Invalid credentials");
  }
  ok("5 failed logins return generic 401 Invalid credentials");

  const locked = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: lockEmail, password: "wrong-password-123" }),
  });
  assert.equal(locked.status, 429, "6th failed login should be locked (429)");
  assert.ok(Number(locked.headers.get("retry-after")) > 0, "Retry-After header missing");
  ok("6th attempt locked with 429 + Retry-After");

  const shortPw = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Short Password",
      email: `short-${RUN_ID}@example.com`,
      password: "123456789",
    }),
  });
  assert.equal(shortPw.status, 400, "9-char password must be rejected");
  ok("Registration rejects passwords shorter than 10 characters");

  console.log("\n4. Valid login + session cookie");
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@lumora.app", password: "password123" }),
  });
  assert.equal(loginRes.status, 200, "Demo login failed; did you run `npm run db:seed`?");
  const setCookie = loginRes.headers.get("set-cookie") || "";
  assert.ok(/HttpOnly/i.test(setCookie), "Session cookie must be HttpOnly");
  assert.ok(/SameSite=Lax/i.test(setCookie), "Session cookie must be SameSite=Lax");
  if (EXPECT_PRODUCTION) {
    assert.ok(/Secure/i.test(setCookie), "Session cookie must be Secure in production");
  }
  const cookie = setCookie.split(";")[0];
  assert.ok(cookie.startsWith("lumora_session="), "Unexpected session cookie name");
  ok("Session cookie is HttpOnly + SameSite=Lax" + (EXPECT_PRODUCTION ? " + Secure" : ""));

  return cookie;
}

async function testItemUrlValidation(cookie) {
  console.log("\n5. URL scheme / SSRF validation on POST /api/items");
  const badUrls = [
    ["javascript:alert(1)", "javascript:"],
    ["data:text/html,<h1>hi</h1>", "data:"],
    ["http://127.0.0.1:8080/internal", "loopback"],
    ["http://[::1]/", "IPv6 loopback"],
    ["http://2130706433/", "encoded integer IP"],
    ["http://169.254.169.254/latest/meta-data/", "cloud metadata IP"],
  ];

  for (const [url, label] of badUrls) {
    const res = await fetch(`${BASE_URL}/api/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ url, title: `Security test ${label}` }),
    });
    assert.equal(res.status, 400, `${label} (${url}) should be rejected with 400`);
  }
  ok("javascript:, data:, loopback, encoded IP and metadata IP rejected");

  const unauth = await fetch(`${BASE_URL}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://example.com/", title: "x" }),
  });
  assert.equal(unauth.status, 401);
  ok("Unauthenticated create returns 401");

  const malformed = await fetch(`${BASE_URL}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: "{not-json",
  });
  const malformedBody = await readJson(malformed);
  assert.equal(malformed.status, 500);
  assert.equal(malformedBody.error, "Internal server error");
  ok("Malformed JSON returns generic 500 without internal details");

  const valid = await fetch(`${BASE_URL}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      url: `https://example.com/?pr1=${RUN_ID}`,
      title: "PR1 security test item",
      thumbnailUrl: "javascript:alert(1)",
      faviconUrl: "data:text/html,x",
    }),
  });
  const validBody = await readJson(valid);
  assert.equal(valid.status, 201, `Valid public URL should be accepted: ${JSON.stringify(validBody)}`);
  assert.ok(validBody.item.url.startsWith("https://example.com/"), "Stored URL must be http/https");
  assert.equal(validBody.item.thumbnailUrl, null, "javascript: thumbnail must be stripped");
  assert.equal(validBody.item.faviconUrl, null, "data: favicon must be stripped");
  ok("Valid URL stored; unsafe thumbnail/favicon URLs stripped");

  return validBody.item.id;
}

async function testMetadata(cookie) {
  console.log("\n6. SSRF validation on POST /api/metadata");
  const unauth = await fetch(`${BASE_URL}/api/metadata`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://example.com/" }),
  });
  assert.equal(unauth.status, 401);

  for (const [url, label] of [
    ["http://127.0.0.1:8080/internal", "loopback"],
    ["http://localhost:3000/api/auth/me", "localhost"],
    ["http://[::ffff:127.0.0.1]/", "IPv4-mapped IPv6"],
    ["http://metadata.google.internal/", "internal hostname"],
    ["file:///etc/passwd", "file scheme"],
    ["javascript:alert(1)", "javascript scheme"],
  ]) {
    const res = await fetch(`${BASE_URL}/api/metadata`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ url }),
    });
    const data = await readJson(res);
    assert.equal(res.status, 400, `${label} should be blocked with 400`);
    assert.equal(data.blocked, true, `${label} must set blocked: true`);
  }
  ok("Loopback, localhost, mapped IPv6, internal host, file: and javascript: blocked");
}

async function testExtensionAuthAndKeys(cookie) {
  console.log("\n7. Extension auth + API keys");

  const preflight = await fetch(`${BASE_URL}/api/v1/extension/save`, { method: "OPTIONS" });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
  assert.ok((preflight.headers.get("access-control-allow-headers") || "").includes("Authorization"));
  assert.ok((preflight.headers.get("access-control-allow-methods") || "").includes("POST"));
  ok("OPTIONS preflight returns CORS headers");

  const save = (headers, body) =>
    fetch(`${BASE_URL}/api/v1/extension/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  const noAuth = await save({}, { url: "https://example.com/" });
  assert.equal(noAuth.status, 401);
  ok("No credentials -> 401");

  // Invalid bearer MUST NOT fall back to the valid session cookie.
  for (const header of ["Bearer lmr_invalid-token", "Basic dXNlcjpwYXNz", "Bearer", "Bearer a b"]) {
    const res = await save(
      { Authorization: header, Cookie: cookie },
      { url: "https://example.com/" }
    );
    assert.equal(res.status, 401, `Authorization: ${header} must not fall back to cookie`);
  }
  ok("Invalid/malformed Authorization never falls back to session cookie");

  const unauthKeys = await fetch(`${BASE_URL}/api/api-keys`);
  assert.equal(unauthKeys.status, 401);

  const createRes = await fetch(`${BASE_URL}/api/api-keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: `PR1 test key ${RUN_ID}`, expiresInDays: 30 }),
  });
  const created = await readJson(createRes);
  assert.equal(createRes.status, 201, `Create key failed: ${JSON.stringify(created)}`);
  assert.ok(created.token.startsWith("lmr_"), "Token should start with lmr_");
  assert.ok(created.token.startsWith(created.apiKey.prefix), "Prefix should match token");
  assert.ok(created.apiKey.prefix.length <= 12, "Prefix must stay short");
  track("apiKey", created.apiKey.id);
  ok("API key created; plaintext token returned once");

  const listRes = await fetch(`${BASE_URL}/api/api-keys`, {
    headers: { Cookie: cookie },
  });
  const listed = await readJson(listRes);
  assert.equal(listRes.status, 200);
  const serialized = JSON.stringify(listed);
  assert.ok(!serialized.includes(created.token), "Full API key token must never be listed");
  assert.ok(!serialized.includes("keyHash"), "Key hash must never be exposed");
  assert.ok(listed.apiKeys.some((k) => k.id === created.apiKey.id && k.prefix === created.apiKey.prefix));
  ok("List shows prefix only (no token, no hash)");

  const jsSave = await save(
    { Authorization: `Bearer ${created.token}` },
    { url: "javascript:alert(1)" }
  );
  assert.equal(jsSave.status, 400);
  ok("Bearer-authenticated extension rejects javascript: URL");

  const validSave = await save(
    { Authorization: `Bearer ${created.token}` },
    { url: `https://example.com/?ext=${RUN_ID}`, note: "via extension test" }
  );
  const savedBody = await readJson(validSave);
  assert.equal(validSave.status, 201, `Valid extension save failed: ${JSON.stringify(savedBody)}`);
  assert.equal(validSave.headers.get("access-control-allow-origin"), "*");
  track("item", savedBody.item?.id);
  ok("Valid API key saves item via extension endpoint");

  const listAfter = await readJson(
    await fetch(`${BASE_URL}/api/api-keys`, { headers: { Cookie: cookie } })
  );
  const usedKey = listAfter.apiKeys.find((k) => k.id === created.apiKey.id);
  assert.ok(usedKey?.lastUsedAt, "lastUsedAt should be updated after use");
  ok("lastUsedAt updated on use");

  const revoked = await fetch(`${BASE_URL}/api/api-keys/${created.apiKey.id}`, {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  assert.equal(revoked.status, 200);

  const afterRevoke = await save(
    { Authorization: `Bearer ${created.token}` },
    { url: `https://example.com/?ext2=${RUN_ID}` }
  );
  assert.equal(afterRevoke.status, 401);
  ok("Revoked key rejected with 401");

  const missingKey = await fetch(`${BASE_URL}/api/api-keys/does-not-exist`, {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  assert.equal(missingKey.status, 404);
  ok("Revoking unknown key returns 404");
}

function demoLoginFlagEnabled() {
  if (process.env.ENABLE_DEMO_LOGIN !== undefined) {
    return process.env.ENABLE_DEMO_LOGIN === "true";
  }
  try {
    const envLocal = fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    const match = envLocal.match(/^\s*ENABLE_DEMO_LOGIN\s*=\s*["']?([^"'\r\n]*)["']?\s*$/m);
    return match ? match[1].trim() === "true" : false;
  } catch {
    return false;
  }
}

async function testDemoFlag() {
  console.log("\n8. Demo buttons dev-flag");
  const res = await fetch(`${BASE_URL}/login`);
  const html = await res.text();
  const rendered = html.includes("Instant Demo Workspaces");
  if (EXPECT_PRODUCTION) {
    assert.ok(!rendered, "Demo buttons must not render in production");
    ok("Demo login buttons absent in production");
  } else if (demoLoginFlagEnabled()) {
    assert.ok(rendered, "Demo buttons must render when ENABLE_DEMO_LOGIN=true (non-production)");
    ok("Demo login buttons render with ENABLE_DEMO_LOGIN=true in dev");
  } else {
    assert.ok(!rendered, "Demo buttons require ENABLE_DEMO_LOGIN=true");
    ok("Demo login buttons hidden unless ENABLE_DEMO_LOGIN=true");
  }
}

async function testDataIntegrity(cookie) {
  console.log("\n9. PR2 data integrity: duplicates, lifecycle, notes, ownership");

  // Duplicate-save policy: return the existing row untouched.
  const url = `https://example.com/?pr2=${RUN_ID}`;
  const first = await fetch(`${BASE_URL}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ url, title: "PR2 original title" }),
  });
  const firstBody = await readJson(first);
  assert.equal(first.status, 201, `Create failed: ${JSON.stringify(firstBody)}`);
  track("item", firstBody.item.id);

  const dup = await fetch(`${BASE_URL}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ url, title: "PR2 overwrite attempt", isFavorite: true }),
  });
  const dupBody = await readJson(dup);
  assert.equal(dup.status, 200, "Duplicate save must return 200");
  assert.equal(dupBody.duplicate, true, "Duplicate save must set duplicate:true");
  assert.equal(dupBody.item.id, firstBody.item.id, "Duplicate must return the existing item");
  assert.equal(dupBody.item.title, "PR2 original title", "Duplicate must not overwrite title");
  assert.equal(dupBody.item.isFavorite, false, "Duplicate must not overwrite favorite");
  ok("Duplicate (user,url) save returns existing item untouched (200, duplicate:true)");

  // Tag creation is idempotent case-insensitively; collection names conflict.
  const tagName = `pr2-tag-${RUN_ID}`;
  const tagCreate = await fetch(`${BASE_URL}/api/tags`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: tagName }),
  });
  const tagCreated = await readJson(tagCreate);
  assert.equal(tagCreate.status, 201, `Tag create failed: ${JSON.stringify(tagCreated)}`);
  track("tag", tagCreated.tag.id);
  const tagAgain = await fetch(`${BASE_URL}/api/tags`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: tagName.toUpperCase() }),
  });
  const tagAgainBody = await readJson(tagAgain);
  assert.equal(tagAgain.status, 200, "Re-creating a tag in another case must return 200");
  assert.equal(tagAgainBody.created, false);
  assert.equal(tagAgainBody.tag.id, tagCreated.tag.id, "Case-insensitive tag must resolve to same row");

  const colName = `pr2-col-${RUN_ID}`;
  const colCreate = await fetch(`${BASE_URL}/api/collections`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: colName }),
  });
  const colCreated = await readJson(colCreate);
  assert.equal(colCreate.status, 201, `Collection create failed: ${JSON.stringify(colCreated)}`);
  track("collection", colCreated.collection?.id);
  const colDup = await fetch(`${BASE_URL}/api/collections`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ name: colName.toUpperCase() }),
  });
  assert.equal(colDup.status, 409, "Case-insensitive duplicate collection must return 409");
  ok("Tags are case-insensitively idempotent; duplicate collection names return 409");

  // Lifecycle invariants: FINISHED => progress 100; lowering progress reopens.
  const itemUrl = `${BASE_URL}/api/items/${firstBody.item.id}`;
  const finished = await fetch(itemUrl, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ status: "FINISHED" }),
  });
  const finishedBody = await readJson(finished);
  assert.equal(finished.status, 200);
  assert.equal(finishedBody.item.status, "FINISHED");
  assert.equal(finishedBody.item.progress, 100, "FINISHED must set progress 100");

  const reopened = await fetch(itemUrl, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ progress: 25 }),
  });
  const reopenedBody = await readJson(reopened);
  assert.equal(reopened.status, 200);
  assert.equal(reopenedBody.item.status, "IN_PROGRESS");
  assert.equal(reopenedBody.item.progress, 25);

  const completed = await fetch(itemUrl, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ progress: 100 }),
  });
  const completedBody = await readJson(completed);
  assert.equal(completed.status, 200);
  assert.equal(completedBody.item.status, "FINISHED", "progress 100 must mark FINISHED");
  assert.equal(completedBody.item.progress, 100);

  const invalidProgress = await fetch(itemUrl, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ progress: 150 }),
  });
  assert.equal(invalidProgress.status, 400, "Out-of-range progress must be rejected");
  ok("Lifecycle invariants enforced server-side (FINISHED <=> progress 100)");

  // Notes: one row per item, upsert replaces in place.
  const noteUrl = `${BASE_URL}/api/items/${firstBody.item.id}/notes`;
  const n1 = await readJson(
    await fetch(noteUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ content: "PR2 note v1" }),
    })
  );
  const n2 = await readJson(
    await fetch(noteUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ content: "PR2 note v2" }),
    })
  );
  assert.ok(n1.note?.id, "First note missing");
  assert.equal(n2.note.id, n1.note.id, "Upsert must keep the same note row");
  assert.equal(n2.note.content, "PR2 note v2");
  const fetchedNote = await readJson(
    await fetch(noteUrl, { headers: { Cookie: cookie } })
  );
  assert.equal(fetchedNote.note.content, "PR2 note v2");
  ok("Notes upsert keeps exactly one note per item");

  // Cross-tenant ownership: Alice cannot tag or edit Demo's item.
  const aliceLogin = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "alice@lumora.app", password: "password123" }),
  });
  assert.equal(aliceLogin.status, 200, "Alice login failed");
  const aliceCookie = (aliceLogin.headers.get("set-cookie") || "").split(";")[0].trim();
  assert.ok(aliceCookie.startsWith("lumora_session="), "Alice session cookie missing");
  const aliceTagRes = await fetch(`${BASE_URL}/api/tags`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: aliceCookie },
    body: JSON.stringify({ name: `alice-pr2-${RUN_ID}` }),
  });
  const aliceTag = await readJson(aliceTagRes);
  assert.equal(aliceTagRes.status, 201);
  track("tag", aliceTag.tag.id, "alice");

  const hijack = await fetch(itemUrl, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ tagIds: [aliceTag.tag.id] }),
  });
  assert.equal(hijack.status, 400, "Linking another user's tag must be rejected with 400");

  const hijackBulk = await fetch(`${BASE_URL}/api/items/bulk`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      action: "addTag",
      itemIds: [firstBody.item.id],
      tagId: aliceTag.tag.id,
    }),
  });
  assert.equal(hijackBulk.status, 404, "Bulk-tagging with another user's tag must be rejected");

  const crossEdit = await fetch(itemUrl, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: aliceCookie },
    body: JSON.stringify({ title: "Stolen by Alice" }),
  });
  assert.equal(crossEdit.status, 404, "Alice must not edit Demo's item");

  const crossBulk = await fetch(`${BASE_URL}/api/items/bulk`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: aliceCookie },
    body: JSON.stringify({ action: "delete", itemIds: [firstBody.item.id] }),
  });
  assert.equal(crossBulk.status, 404, "Alice's bulk delete of Demo's item must affect nothing");
  ok("Cross-tenant links and edits rejected (400/404)");

  // Honest 404s when nothing matched.
  for (const [method, path, body] of [
    ["DELETE", "/api/items/does-not-exist", null],
    ["DELETE", "/api/tags/does-not-exist", null],
    ["DELETE", "/api/collections/does-not-exist", null],
    ["POST", "/api/items/bulk", { action: "delete", itemIds: ["does-not-exist"] }],
    ["POST", "/api/items/bulk", { action: "status", itemIds: ["does-not-exist"], status: "ARCHIVED" }],
    ["POST", "/api/items/bulk", { action: "addTag", itemIds: [firstBody.item.id], tagId: "does-not-exist" }],
  ]) {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: { "Content-Type": "application/json", Cookie: cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.equal(res.status, 404, `${method} ${path} ${JSON.stringify(body)} should return 404, got ${res.status}`);
  }
  ok("Missing deletes and unmatched bulk actions return honest 404s");
}

async function testPaginationAndSearch(cookie) {
  console.log("\n10. PR3 pagination, SQL-first filters & search limits");

  const page1Res = await fetch(`${BASE_URL}/api/items?limit=2&offset=0`, {
    headers: { Cookie: cookie },
  });
  assert.equal(page1Res.status, 200);
  const page1 = await readJson(page1Res);
  assert.equal(page1.limit, 2);
  assert.equal(page1.offset, 0, "offset=0 must be honored");
  assert.equal(page1.items.length, 2);
  assert.ok(page1.total > 2, "total count must exceed page size");
  assert.ok(page1.stats && typeof page1.stats.total === "number", "stats must remain in response");
  assert.equal(page1.stats.total, page1.total, "stats.total matches unfiltered total");

  const page2 = await readJson(
    await fetch(`${BASE_URL}/api/items?limit=2&offset=2`, { headers: { Cookie: cookie } })
  );
  assert.equal(page2.offset, 2);
  assert.equal(page2.total, page1.total);
  const page1Ids = new Set(page1.items.map((i) => i.id));
  assert.ok(page2.items.every((i) => !page1Ids.has(i.id)), "pages must be disjoint");
  ok("GET /api/items returns { items, total, limit, offset, stats } with disjoint pages");

  const clampHigh = await readJson(
    await fetch(`${BASE_URL}/api/items?limit=500`, { headers: { Cookie: cookie } })
  );
  assert.equal(clampHigh.limit, 100, "limit must clamp to 100");
  assert.ok(clampHigh.items.length <= 100);
  const clampLow = await readJson(
    await fetch(`${BASE_URL}/api/items?limit=0`, { headers: { Cookie: cookie } })
  );
  assert.equal(clampLow.limit, 1, "limit must clamp to 1");
  assert.equal(clampLow.items.length, 1);
  const negativeOffset = await fetch(`${BASE_URL}/api/items?offset=-1`, {
    headers: { Cookie: cookie },
  });
  assert.equal(negativeOffset.status, 400, "negative offset must be rejected");

  const hugeOffset = await readJson(
    await fetch(`${BASE_URL}/api/items?offset=100000`, { headers: { Cookie: cookie } })
  );
  assert.equal(hugeOffset.items.length, 0);
  assert.equal(hugeOffset.total, page1.total, "total is unaffected by offset");
  ok("limit clamps to 1..100, negative offset rejected, huge offset returns empty page + total");

  // Tag/collection filters must apply before LIMIT, so a limit=1 page still
  // finds an older tagged item even though newer untagged items exist.
  const tag = await readJson(
    await fetch(`${BASE_URL}/api/tags`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ name: `pr3-filter-${RUN_ID}` }),
    })
  );
  track("tag", tag.tag?.id);
  const col = await readJson(
    await fetch(`${BASE_URL}/api/collections`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ name: `pr3-col-${RUN_ID}` }),
    })
  );
  track("collection", col.collection?.id);
  const collectionId = col.collection.id;
  const createRes = await fetch(`${BASE_URL}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      url: `https://example.com/?pr3=${RUN_ID}`,
      title: "PR3 filtered item",
      tagIds: [tag.tag.id],
      collectionIds: [collectionId],
    }),
  });
  const created = await readJson(createRes);
  assert.equal(createRes.status, 201, `PR3 item create failed: ${JSON.stringify(created)}`);
  track("item", created.item?.id);
  // Add newer untagged items so the filtered item is no longer near the top.
  for (let i = 0; i < 3; i += 1) {
    const newerRes = await fetch(`${BASE_URL}/api/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        url: `https://example.com/?pr3-newer=${RUN_ID}-${i}`,
        title: `PR3 newer ${i}`,
      }),
    });
    const newer = await readJson(newerRes);
    assert.equal(newerRes.status, 201, `PR3 newer item create failed: ${JSON.stringify(newer)}`);
    track("item", newer.item?.id);
  }

  const byTag = await readJson(
    await fetch(`${BASE_URL}/api/items?tagId=${tag.tag.id}&limit=1`, {
      headers: { Cookie: cookie },
    })
  );
  assert.equal(byTag.total, 1, "tag-filtered total must be 1");
  assert.equal(byTag.items.length, 1, "tag filter must run before LIMIT");
  assert.equal(byTag.items[0].id, created.item.id);

  const byCollection = await readJson(
    await fetch(`${BASE_URL}/api/items?collectionId=${collectionId}&limit=1`, {
      headers: { Cookie: cookie },
    })
  );
  assert.equal(byCollection.total, 1, "collection-filtered total must be 1");
  assert.equal(byCollection.items[0].id, created.item.id);
  ok("Tag/collection filter runs in SQL before LIMIT and returns filtered totals");

  // Search: DB-level limit/clamp and case-preserving snippets.
  const searchLimited = await readJson(
    await fetch(`${BASE_URL}/api/search?q=redis&limit=1`, { headers: { Cookie: cookie } })
  );
  assert.equal(searchLimited.results.length, 1, "search limit must apply");
  const searchClamped = await readJson(
    await fetch(`${BASE_URL}/api/search?q=redis&limit=500`, { headers: { Cookie: cookie } })
  );
  assert.ok(searchClamped.results.length <= 100, "search limit clamps to 100");

  const searchNote = await readJson(
    await fetch(`${BASE_URL}/api/search?q=CACHE%20EVICTION`, { headers: { Cookie: cookie } })
  );
  assert.ok(searchNote.results.length > 0, "note content must be searchable");
  const snippet = searchNote.results[0].matchSnippet || "";
  assert.ok(snippet.includes("cache eviction"), "snippet must preserve original note casing");
  assert.ok(!snippet.includes("CACHE EVICTION"), "snippet must not be lowercased");
  ok("Search caps limits at 100 and keeps original casing in note snippets");

  // Dashboard is assembled from a single library fetch + stats aggregate.
  const dashboard = await readJson(
    await fetch(`${BASE_URL}/api/dashboard`, { headers: { Cookie: cookie } })
  );
  assert.ok(Array.isArray(dashboard.recentItems), "dashboard must include recentItems");
  assert.ok(Array.isArray(dashboard.continueItems));
  assert.ok(Array.isArray(dashboard.quickWins));
  assert.ok(Array.isArray(dashboard.recommendations));
  assert.ok(dashboard.stats && dashboard.stats.total > 0);
  ok("Dashboard API returns derived sections + stats");
}

async function testPr4Hardening(cookie) {
  console.log("\n11. PR4 validation hardening & duration estimates");

  // Zod hardening: oversized title, >20 tagNames, >100 bulk itemIds and
  // malformed numeric query params must all be rejected with 400.
  const postItem = (body) =>
    fetch(`${BASE_URL}/api/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(body),
    });

  const longTitle = await postItem({
    url: `https://example.com/?pr4-title=${RUN_ID}`,
    title: "x".repeat(301),
  });
  assert.equal(longTitle.status, 400, "Title longer than 300 characters must be rejected");

  const tooManyTags = await postItem({
    url: `https://example.com/?pr4-tags=${RUN_ID}`,
    title: "PR4 too many tags",
    tagNames: Array.from({ length: 21 }, (_, i) => `pr4-tag-${i}`),
  });
  assert.equal(tooManyTags.status, 400, "More than 20 tagNames must be rejected");

  const tooManyBulk = await fetch(`${BASE_URL}/api/items/bulk`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      action: "archive",
      itemIds: Array.from({ length: 101 }, (_, i) => `id-${i}`),
    }),
  });
  assert.equal(tooManyBulk.status, 400, "More than 100 bulk itemIds must be rejected");

  for (const query of ["limit=abc", "limit=1.5", "limit=Infinity"]) {
    const res = await fetch(`${BASE_URL}/api/items?${query}`, { headers: { Cookie: cookie } });
    assert.equal(res.status, 400, `Query "${query}" must be rejected with 400`);
    const searchRes = await fetch(`${BASE_URL}/api/search?${query}`, {
      headers: { Cookie: cookie },
    });
    assert.equal(searchRes.status, 400, `Search query "${query}" must be rejected with 400`);
  }
  const fractionalOffset = await fetch(`${BASE_URL}/api/items?offset=1.5`, {
    headers: { Cookie: cookie },
  });
  assert.equal(fractionalOffset.status, 400, "Fractional offset must be rejected with 400");
  ok("Oversized title/tags/bulk arrays and malformed numeric query params return 400");

  // Unknown durations stay null; reading-time estimates are flagged and excluded
  // from Quick Wins; an explicit duration edit clears the flag and qualifies.
  const estimatedRes = await postItem({
    url: `https://example.com/?pr4-est=${RUN_ID}`,
    title: "PR4 estimated reading time",
    type: "article",
    duration: 5,
    durationIsEstimate: true,
  });
  const estimatedBody = await readJson(estimatedRes);
  assert.equal(estimatedRes.status, 201, `Estimate create failed: ${JSON.stringify(estimatedBody)}`);
  track("item", estimatedBody.item?.id);
  assert.equal(estimatedBody.item.duration, 5);
  assert.equal(estimatedBody.item.durationIsEstimate, true, "Estimate flag must persist");

  const knownRes = await postItem({
    url: `https://example.com/?pr4-known=${RUN_ID}`,
    title: "PR4 known duration",
    duration: 5,
  });
  const knownBody = await readJson(knownRes);
  assert.equal(knownRes.status, 201, `Known create failed: ${JSON.stringify(knownBody)}`);
  track("item", knownBody.item?.id);
  assert.equal(knownBody.item.duration, 5);
  assert.equal(knownBody.item.durationIsEstimate, false);

  const unknownRes = await postItem({
    url: `https://example.com/?pr4-unknown=${RUN_ID}`,
    title: "PR4 unknown duration",
  });
  const unknownBody = await readJson(unknownRes);
  assert.equal(unknownRes.status, 201, `Unknown create failed: ${JSON.stringify(unknownBody)}`);
  track("item", unknownBody.item?.id);
  assert.equal(unknownBody.item.duration, null, "Unknown duration must stay null (never faked)");
  assert.equal(unknownBody.item.durationIsEstimate, false);
  ok("Durations stay null when unknown and reading-time estimates are flagged");

  const dashboard = await readJson(
    await fetch(`${BASE_URL}/api/dashboard`, { headers: { Cookie: cookie } })
  );
  assert.ok(
    dashboard.quickWins.some((i) => i.id === knownBody.item.id),
    "Known 5-minute item must appear in Quick Wins"
  );
  assert.ok(
    !dashboard.quickWins.some((i) => i.id === estimatedBody.item.id),
    "Estimated reading time must not appear in Quick Wins"
  );
  ok("Quick Wins excludes estimated reading times");

  const confirmRes = await fetch(`${BASE_URL}/api/items/${estimatedBody.item.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ duration: 5 }),
  });
  const confirmBody = await readJson(confirmRes);
  assert.equal(confirmRes.status, 200);
  assert.equal(
    confirmBody.item.durationIsEstimate,
    false,
    "Explicit duration update must clear the estimate flag"
  );
  const dashboardAfter = await readJson(
    await fetch(`${BASE_URL}/api/dashboard`, { headers: { Cookie: cookie } })
  );
  assert.ok(
    dashboardAfter.quickWins.some((i) => i.id === estimatedBody.item.id),
    "User-confirmed duration must qualify for Quick Wins"
  );
  ok("Explicit duration edit clears the estimate flag and qualifies for Quick Wins");
}

async function testLogoutAll(cookie) {
  console.log("\n12. Session revocation (logout-all / token version)");
  const res = await fetch(`${BASE_URL}/api/auth/logout-all`, {
    method: "POST",
    headers: { Cookie: cookie },
  });
  assert.equal(res.status, 200);

  // Replaying the old cookie must fail because tokenVersion was bumped.
  const me = await fetch(`${BASE_URL}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(me.status, 401, "Token issued before logout-all must be rejected");
  const fresh = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@lumora.app", password: "password123" }),
  });
  assert.equal(fresh.status, 200, "Fresh login after logout-all should succeed");
  ok("logout-all invalidates existing tokens; fresh login works");
}

async function freshCookie(email) {
  try {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "password123" }),
    });
    if (res.status !== 200) return null;
    const cookie = (res.headers.get("set-cookie") || "").split(";")[0].trim();
    return cookie.startsWith("lumora_session=") ? cookie : null;
  } catch {
    return null;
  }
}

async function cleanupRun() {
  if (cleanup.resources.length === 0) return;
  const cookies = {
    demo: await freshCookie("demo@lumora.app"),
    alice: await freshCookie("alice@lumora.app"),
  };
  const pathFor = (kind, id) => {
    if (kind === "item") return `/api/items/${id}`;
    if (kind === "tag") return `/api/tags/${id}`;
    if (kind === "collection") return `/api/collections/${id}`;
    return `/api/api-keys/${id}`;
  };
  const failures = [];
  for (const { kind, id, owner } of [...cleanup.resources].reverse()) {
    const cookie = cookies[owner];
    if (!cookie) {
      failures.push(`${kind} ${id}: no ${owner} session for cleanup`);
      continue;
    }
    try {
      const res = await fetch(`${BASE_URL}${pathFor(kind, id)}`, {
        method: "DELETE",
        headers: { Cookie: cookie },
      });
      if (res.status !== 200 && res.status !== 404) {
        failures.push(`${kind} ${id}: HTTP ${res.status}`);
      }
    } catch (err) {
      failures.push(`${kind} ${id}: ${err.message}`);
    }
  }
  if (failures.length > 0) {
    console.warn(`\n⚠️  Cleanup completed with issues: ${failures.join("; ")}`);
  } else {
    console.log(`\n🧹 Cleaned up ${cleanup.resources.length} test resource(s)`);
  }
}

async function main() {
  console.log(`Lumora PR1-PR4 security, integrity, performance & hardening checks against ${BASE_URL}`);
  const probe = await fetch(`${BASE_URL}/`).catch(() => null);
  if (!probe) {
    console.error(`Cannot reach ${BASE_URL}. Start the server first.`);
    process.exit(1);
  }

  try {
    await testHeaders();
    await testSeedRemoved();
    const cookie = await testLoginAndCookie();
    track("item", await testItemUrlValidation(cookie));
    await testMetadata(cookie);
    await testExtensionAuthAndKeys(cookie);
    await testDemoFlag();
    await testDataIntegrity(cookie);
    await testPaginationAndSearch(cookie);
    await testPr4Hardening(cookie);
    await testLogoutAll(cookie);

    console.log(`\n✅ All ${passed} security & data-integrity API checks passed.`);
  } finally {
    await cleanupRun();
  }
}

main().catch((err) => {
  console.error("\n❌ Security checks failed:", err);
  process.exit(1);
});
