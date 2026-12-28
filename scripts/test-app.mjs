import { strict as assert } from "assert";

/**
 * End-to-end API checks. Run against a seeded server:
 *   npm run db:seed
 *   METADATA_OFFLINE=true npm run dev   (or: METADATA_OFFLINE=true npm start)
 *   BASE_URL=http://localhost:3000 node scripts/test-app.mjs
 *
 * Set METADATA_OFFLINE=true on the server to skip outbound GitHub/YouTube
 * enrichment (recommended for tests; assertions pass with live enrichment or
 * with deterministic fallback metadata). Every run creates uniquely named
 * items/tags and removes them again in a cleanup step, so it is idempotent.
 */

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const RUN_ID = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

async function readJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { _raw: text };
  }
}

function extractSessionCookie(res, label) {
  const setCookie = res.headers.get("set-cookie");
  assert.ok(setCookie, `${label}: login must issue a Set-Cookie header`);
  const cookie = setCookie.split(";")[0].trim();
  assert.ok(cookie.startsWith("lumora_session="), `${label}: unexpected session cookie`);
  return cookie;
}

async function api(path, { cookie, method = "GET", body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function login(email, label) {
  const res = await api("/api/auth/login", {
    method: "POST",
    body: { email, password: "password123" },
  });
  assert.equal(res.status, 200, `${label}: login should succeed with 200`);
  return extractSessionCookie(res, label);
}

async function runTests() {
  console.log("🚀 Starting Lumora Automated End-to-End Test Suite...\n");

  const cleanup = { cookie: null, itemIds: [], tagIds: [] };

  async function cleanupRun() {
    if (!cleanup.cookie) return;
    const failures = [];
    for (const itemId of [...cleanup.itemIds].reverse()) {
      try {
        const res = await api(`/api/items/${itemId}`, { method: "DELETE", cookie: cleanup.cookie });
        if (res.status !== 200 && res.status !== 404) failures.push(`item ${itemId}: ${res.status}`);
      } catch (err) {
        failures.push(`item ${itemId}: ${err.message}`);
      }
    }
    for (const tagId of [...cleanup.tagIds].reverse()) {
      try {
        const res = await api(`/api/tags/${tagId}`, { method: "DELETE", cookie: cleanup.cookie });
        if (res.status !== 200 && res.status !== 404) failures.push(`tag ${tagId}: ${res.status}`);
      } catch (err) {
        failures.push(`tag ${tagId}: ${err.message}`);
      }
    }
    if (failures.length > 0) {
      console.warn(`⚠️  Cleanup completed with issues: ${failures.join("; ")}`);
    } else if (cleanup.itemIds.length > 0 || cleanup.tagIds.length > 0) {
      console.log(
        `\n🧹 Cleaned up ${cleanup.itemIds.length} item(s) and ${cleanup.tagIds.length} tag(s)`
      );
    }
  }

  try {
    // 1. Test Landing Page
    console.log("1️⃣ Testing Landing Page GET /...");
    const homeRes = await api("/");
    assert.equal(homeRes.status, 200, "Landing page should return 200");
    const homeHtml = await homeRes.text();
    assert.ok(homeHtml.includes("Lumora"), "Landing page must mention Lumora");
    console.log("   ✅ Landing page OK");

    // 2. Test Login & Session Cookie
    console.log("2️⃣ Testing Auth Login POST /api/auth/login...");
    const alexCookie = await login("demo@lumora.app", "Alex login");
    cleanup.cookie = alexCookie;
    console.log("   ✅ Alex Chen authenticated, session cookie acquired");

    // 3. Test Dashboard API
    console.log("3️⃣ Testing Dashboard Data API GET /api/dashboard...");
    const dashRes = await api("/api/dashboard", { cookie: alexCookie });
    assert.equal(dashRes.status, 200, "Dashboard API should return 200");
    const dashData = await readJson(dashRes);
    assert.ok(dashData.continueItems, "Dashboard must have continueItems");
    assert.ok(dashData.quickWins, "Dashboard must have quickWins");
    assert.ok(dashData.recommendations, "Dashboard must have recommendations");
    assert.ok(dashData.stats, "Dashboard must have stats");
    console.log(
      `   ✅ Dashboard loaded: ${dashData.recentItems.length} recent, ${dashData.continueItems.length} continue items`
    );

    // 4. Test SSRF Protection on Metadata API
    console.log("4️⃣ Testing SSRF Protection on /api/metadata...");
    const ssrfRes = await api("/api/metadata", {
      method: "POST",
      cookie: alexCookie,
      body: { url: "http://127.0.0.1:8080/internal" },
    });
    assert.equal(ssrfRes.status, 400, "Loopback URL must be blocked by SSRF filter");
    const ssrfData = await readJson(ssrfRes);
    assert.ok(ssrfData.blocked, "Response must flag blocked URL");
    console.log("   ✅ SSRF successfully blocked 127.0.0.1 request");

    // 5. Test Quick Save Metadata Extraction (no live-service dependency:
    //    online enrichment and the METADATA_OFFLINE fallback both yield the
    //    deterministic owner/repo title, github type and null duration).
    console.log("5️⃣ Testing Metadata Extraction for GitHub...");
    const metaRes = await api("/api/metadata", {
      method: "POST",
      cookie: alexCookie,
      body: { url: "https://github.com/facebook/react" },
    });
    assert.equal(metaRes.status, 200, "Metadata fetch must succeed");
    const metaData = await readJson(metaRes);
    assert.equal(metaData.metadata.type, "github");
    assert.ok(metaData.metadata.title.includes("facebook/react"));
    assert.equal(metaData.metadata.duration, null, "Unknown duration must stay null");
    assert.equal(metaData.metadata.durationIsEstimate, false);
    console.log(`   ✅ Metadata extracted: "${metaData.metadata.title}" (${metaData.metadata.type})`);

    // 6. Test Saving Item to Inbox
    console.log("6️⃣ Testing Save Item to Inbox POST /api/items...");
    const uniqueUrl = `https://github.com/facebook/react?e2e=${RUN_ID}`;
    const createRes = await api("/api/items", {
      method: "POST",
      cookie: alexCookie,
      body: {
        url: uniqueUrl,
        title: "facebook/react — A declarative UI library",
        description: "The library for web and native user interfaces",
        domain: "github.com",
        type: "github",
        tagNames: [`e2e-react-${RUN_ID}`, `e2e-frontend-${RUN_ID}`],
        status: "INBOX",
        note: "Test note for React UI library",
      },
    });
    assert.equal(createRes.status, 201, "Item creation should return 201");
    const createdItem = (await readJson(createRes)).item;
    assert.equal(createdItem.status, "INBOX");
    cleanup.itemIds.push(createdItem.id);
    for (const tag of createdItem.tags) cleanup.tagIds.push(tag.id);
    console.log(`   ✅ Item saved to Inbox with ID: ${createdItem.id}`);

    // 7. Test Global ⌘K Search API
    console.log("7️⃣ Testing Global ⌘K Search GET /api/search?q=redis...");
    const searchRes = await api("/api/search?q=redis", { cookie: alexCookie });
    assert.equal(searchRes.status, 200, "Search API should return 200");
    const searchResults = (await readJson(searchRes)).results;
    assert.ok(searchResults.length > 0, "Search should return matching items");
    assert.ok(searchResults[0].matchScore > 0, "Top result must have relevance score");
    console.log(
      `   ✅ Search matched "${searchResults[0].title}" (Score: ${searchResults[0].matchScore})`
    );

    // 8. Test Item Progress & Status Update
    console.log("8️⃣ Testing Item Update PATCH /api/items/[id]...");
    const updateRes = await api(`/api/items/${createdItem.id}`, {
      method: "PATCH",
      cookie: alexCookie,
      body: {
        progress: 75,
        status: "IN_PROGRESS",
        isFavorite: true,
      },
    });
    assert.equal(updateRes.status, 200, "Update item should return 200");
    const updatedItem = (await readJson(updateRes)).item;
    assert.equal(updatedItem.progress, 75);
    assert.equal(updatedItem.status, "IN_PROGRESS");
    assert.equal(updatedItem.isFavorite, true);
    console.log("   ✅ Progress updated to 75%, status to IN_PROGRESS, favorite toggled");

    // 9. Test Browser Extension Save API
    console.log("9️⃣ Testing Browser Extension API POST /api/v1/extension/save...");
    const extRes = await api("/api/v1/extension/save", {
      method: "POST",
      cookie: alexCookie,
      body: {
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        note: "Saved via browser extension 1-click test",
        tagNames: ["youtube-save"],
      },
    });
    // This URL is already seeded for the demo user. The duplicate-save policy
    // returns the existing item untouched (200 + duplicate:true) instead of
    // creating a second row or overwriting notes/tags. Duplicates are resolved
    // before any remote metadata lookup.
    assert.equal(extRes.status, 200, "Extension save of an existing URL must return 200");
    const extData = await readJson(extRes);
    assert.ok(extData.item.id);
    assert.equal(extData.duplicate, true, "Duplicate save must be flagged");
    assert.equal(extData.item.title, "Building a Redis Clone From Scratch in C");
    assert.ok(
      extData.item.notes?.some((n) => n.content.includes("Important section around 18:30")),
      "Existing note must be preserved on duplicate save"
    );
    console.log(
      `   ✅ Extension detected duplicate and returned existing item: "${extData.item.title}"`
    );

    // 10. Test Multi-User Data Isolation
    console.log("🔟 Testing Strict Data Isolation between Alex and Alice...");
    const aliceCookie = await login("alice@lumora.app", "Alice login");

    const aliceItemsRes = await api("/api/items", { cookie: aliceCookie });
    assert.equal(aliceItemsRes.status, 200);
    const aliceItems = (await readJson(aliceItemsRes)).items;

    // Alice should NOT see Alex's items
    const hasAlexItems = aliceItems.some(
      (i) => i.id === createdItem.id || i.title.includes("Redis Clone")
    );
    assert.equal(hasAlexItems, false, "CRITICAL: Alice must never see Alex's items!");

    // Attempting to access Alex's item directly with Alice's cookie must 404
    const breachAttemptRes = await api(`/api/items/${createdItem.id}`, { cookie: aliceCookie });
    assert.equal(
      breachAttemptRes.status,
      404,
      "Alice accessing Alex's item directly must return 404 Not Found"
    );
    console.log("   ✅ Complete Data Isolation verified: Cross-user access blocked!");

    // 11. Test Pagination, SQL Filters & Search Limits (PR3)
    console.log("1️⃣1️⃣ Testing PR3 pagination, filtered pages & search limits...");
    const page1Res = await api("/api/items?limit=2&offset=0", { cookie: alexCookie });
    assert.equal(page1Res.status, 200);
    const page1 = await readJson(page1Res);
    assert.equal(page1.limit, 2, "limit should be echoed");
    assert.equal(page1.offset, 0, "offset=0 must be honored");
    assert.equal(page1.items.length, 2, "first page should have 2 items");
    assert.ok(typeof page1.total === "number" && page1.total > 2, "total must be returned");
    assert.ok(page1.stats && page1.stats.total === page1.total, "stats must remain present");

    const page2 = await readJson(await api("/api/items?limit=2&offset=2", { cookie: alexCookie }));
    assert.equal(page2.offset, 2);
    assert.equal(page2.total, page1.total, "total is stable across pages");
    const page1Ids = new Set(page1.items.map((i) => i.id));
    assert.ok(page2.items.every((i) => !page1Ids.has(i.id)), "pages must not overlap");

    const clampHigh = await readJson(await api("/api/items?limit=500", { cookie: alexCookie }));
    assert.equal(clampHigh.limit, 100, "limit must clamp to 100");
    const clampLow = await readJson(await api("/api/items?limit=0", { cookie: alexCookie }));
    assert.equal(clampLow.limit, 1, "limit must clamp to 1");
    assert.equal(clampLow.items.length, 1);
    const negativeOffset = await api("/api/items?offset=-1", { cookie: alexCookie });
    assert.equal(negativeOffset.status, 400, "negative offset must be rejected");

    const tagId = createdItem.tags[0].id;
    const tagPage = await readJson(
      await api(`/api/items?tagId=${encodeURIComponent(tagId)}&limit=1`, { cookie: alexCookie })
    );
    assert.equal(tagPage.limit, 1);
    assert.ok(tagPage.total >= 1, "tag-filtered total must include the tagged item");
    assert.ok(
      tagPage.items.every((i) => i.tags.some((t) => t.id === tagId)),
      "tag filter must run before LIMIT"
    );

    const limitedSearch = await readJson(await api("/api/search?q=redis&limit=1", { cookie: alexCookie }));
    assert.equal(limitedSearch.results.length, 1, "search limit must be honored");
    const clampedSearch = await readJson(
      await api("/api/search?q=redis&limit=500", { cookie: alexCookie })
    );
    assert.ok(clampedSearch.results.length <= 100, "search limit must clamp to 100");
    const snippetSearch = await readJson(
      await api("/api/search?q=CACHE%20EVICTION", { cookie: alexCookie })
    );
    assert.ok(snippetSearch.results.length > 0, "note search must match");
    assert.ok(
      snippetSearch.results[0].matchSnippet.includes("cache eviction"),
      "note snippet must preserve original casing"
    );
    assert.ok(
      !snippetSearch.results[0].matchSnippet.includes("CACHE EVICTION"),
      "note snippet must not be lowercased"
    );
    console.log(
      "   ✅ Pagination metadata, limit clamps, SQL-first tag filter and capped case-preserving search verified"
    );

    console.log("\n🎉 ALL 11 END-TO-END TESTS PASSED WITH 100% SUCCESS!");
  } finally {
    await cleanupRun();
  }
}

runTests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
