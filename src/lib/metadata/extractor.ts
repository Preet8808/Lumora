import * as cheerio from "cheerio";
import { isSafeUrl, toHttpUrl } from "./ssrf";
import { safeFetchText } from "./safe-fetch";

/** Resolves a possibly-relative URL against `base` and keeps only http/https. */
function resolveHttpUrl(value: string | null | undefined, base: string): string | null {
  if (!value) return null;
  try {
    return toHttpUrl(new URL(value, base).toString());
  } catch {
    return null;
  }
}

export type MetadataType = "youtube" | "github" | "reddit" | "article" | "website";
export type HostKind = "youtube" | "github" | "reddit" | "other";

export const READING_TIME_MIN_WORDS = 100;
export const WORDS_PER_MINUTE = 200;
export const MAX_ESTIMATED_MINUTES = 60;

const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{6,20}$/;
const YOUTUBE_RESERVED_IDS = new Set(["videoseries", "live_stream", "watch", "embed"]);

// Top-level GitHub routes that are never `<owner>/<repo>` shorthand. Without
// this list paths like `/settings/profile` or `/topics/react` would be probed
// as repositories.
const GITHUB_RESERVED_TOP_LEVEL = new Set([
  "about",
  "account",
  "apps",
  "blog",
  "business",
  "codespaces",
  "collections",
  "contact",
  "copilot",
  "customer-stories",
  "dashboard",
  "developer",
  "discussions",
  "docs",
  "education",
  "enterprise",
  "events",
  "explore",
  "features",
  "gist",
  "git-guides",
  "github",
  "home",
  "issues",
  "join",
  "learn",
  "login",
  "logout",
  "marketplace",
  "mobile",
  "models",
  "new",
  "nonprofit",
  "notifications",
  "open-source",
  "organizations",
  "orgs",
  "packages",
  "partners",
  "premium-support",
  "pricing",
  "pull",
  "pulls",
  "readme",
  "releases",
  "resources",
  "search",
  "security",
  "sessions",
  "settings",
  "signup",
  "site",
  "skills",
  "solutions",
  "spark",
  "sponsors",
  "stars",
  "status",
  "team",
  "terms",
  "topics",
  "trending",
  "users",
  "watching",
  "why-github",
  "workflows",
]);

const GITHUB_OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

export interface ExtractedMetadata {
  url: string;
  domain: string;
  title: string;
  description: string;
  type: MetadataType;
  thumbnailUrl?: string | null;
  faviconUrl?: string | null;
  author?: string | null;
  /** Length in minutes, or null when unknown. */
  duration?: number | null;
  /** True when `duration` is an estimated reading time, not a known length. */
  durationIsEstimate?: boolean;
  stars?: number | null;
  language?: string | null;
  extra?: Record<string, unknown>;
}

/**
 * When `METADATA_OFFLINE=true|1`, extraction skips all outbound enrichment
 * requests and returns deterministic fallback metadata instead. Useful for
 * offline development and end-to-end tests; SSRF validation still runs.
 */
export function isMetadataOffline(): boolean {
  const value = process.env.METADATA_OFFLINE?.trim().toLowerCase();
  return value === "1" || value === "true";
}

export function normalizeHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.+$/, "");
}

/**
 * Exact-or-subdomain host match. `youtube.com.evil.com` and
 * `notyoutube.com` do NOT match `youtube.com`.
 */
export function isHostOrSubdomain(hostname: string, bareDomain: string): boolean {
  const host = normalizeHostname(hostname);
  const base = normalizeHostname(bareDomain);
  if (!host || !base) return false;
  return host === base || host.endsWith(`.${base}`);
}

export function classifyHost(hostname: string): HostKind {
  if (isHostOrSubdomain(hostname, "youtube.com") || isHostOrSubdomain(hostname, "youtu.be")) {
    return "youtube";
  }
  if (isHostOrSubdomain(hostname, "github.com")) {
    return "github";
  }
  if (isHostOrSubdomain(hostname, "reddit.com")) {
    return "reddit";
  }
  return "other";
}

/** Extracts a YouTube video id from /watch, /shorts/, /live/, /embed/ and youtu.be URLs. */
export function parseYouTubeVideoId(input: string | URL): string | null {
  let url: URL;
  try {
    url = typeof input === "string" ? new URL(input) : input;
  } catch {
    return null;
  }
  const host = normalizeHostname(url.hostname);
  const segments = url.pathname.split("/").filter(Boolean);
  let candidate: string | null = null;

  if (isHostOrSubdomain(host, "youtu.be")) {
    candidate = segments[0] ?? null;
  } else if (isHostOrSubdomain(host, "youtube.com")) {
    const first = segments[0]?.toLowerCase();
    if (first === "watch") {
      candidate = url.searchParams.get("v");
    } else if (
      first === "shorts" ||
      first === "live" ||
      first === "embed" ||
      first === "v" ||
      first === "e"
    ) {
      candidate = segments[1] ?? null;
    }
  } else {
    return null;
  }

  if (!candidate) return null;
  const id = candidate.split(/[?&#/]/)[0] ?? "";
  if (!id || YOUTUBE_RESERVED_IDS.has(id.toLowerCase()) || !YOUTUBE_ID_PATTERN.test(id)) {
    return null;
  }
  return id;
}

/** Parses `github.com/<owner>/<repo>[...]` routes and rejects non-repository pages. */
export function parseGitHubRepo(input: string | URL): { owner: string; repo: string } | null {
  let url: URL;
  try {
    url = typeof input === "string" ? new URL(input) : input;
  } catch {
    return null;
  }
  const host = normalizeHostname(url.hostname);
  if (host !== "github.com" && host !== "www.github.com") return null;

  const segments = url.pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;

  const owner = segments[0];
  let repo = segments[1];
  if (GITHUB_RESERVED_TOP_LEVEL.has(owner.toLowerCase())) return null;
  if (!GITHUB_OWNER_PATTERN.test(owner)) return null;

  if (repo.toLowerCase().endsWith(".git")) {
    repo = repo.slice(0, -4);
  }
  if (!repo || repo === "." || repo === ".." || !GITHUB_REPO_PATTERN.test(repo)) {
    return null;
  }
  return { owner, repo };
}

/**
 * Estimates reading time for real article bodies only. Short pages, app
 * shells and empty bodies return null instead of a fabricated duration.
 */
export function estimateReadingMinutes(text: string): number | null {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  const wordCount = normalized.split(" ").length;
  if (wordCount < READING_TIME_MIN_WORDS) return null;
  return Math.min(
    MAX_ESTIMATED_MINUTES,
    Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE))
  );
}

export async function extractMetadata(rawUrl: string): Promise<ExtractedMetadata> {
  // Normalize URL
  let targetUrl = rawUrl.trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    targetUrl = "https://" + targetUrl;
  }

  const safeCheck = await isSafeUrl(targetUrl);
  if (!safeCheck.safe || !safeCheck.url) {
    throw new Error(safeCheck.reason || "Invalid or restricted URL");
  }

  // Store only the canonicalized http/https URL that passed validation.
  targetUrl = safeCheck.url.toString();
  const hostname = normalizeHostname(safeCheck.url.hostname);
  const domain = hostname.replace(/^www\./, "");
  const defaultFavicon = `https://www.google.com/s2/favicons?domain=${domain}&sz=128`;

  if (isMetadataOffline()) {
    return offlineMetadata(targetUrl, domain, defaultFavicon);
  }

  // 1. Specialized: YouTube
  if (classifyHost(hostname) === "youtube") {
    return extractYouTubeMetadata(targetUrl, domain, defaultFavicon);
  }

  // 2. Specialized: GitHub
  if (classifyHost(hostname) === "github") {
    return extractGitHubMetadata(targetUrl, domain, defaultFavicon);
  }

  // 3. Specialized: Reddit
  if (classifyHost(hostname) === "reddit") {
    return extractRedditMetadata(targetUrl, domain, defaultFavicon);
  }

  // 4. General HTML & OpenGraph metadata extraction
  return extractGeneralMetadata(targetUrl, domain, defaultFavicon);
}

// YouTube Extractor
async function extractYouTubeMetadata(
  url: string,
  domain: string,
  defaultFavicon: string
): Promise<ExtractedMetadata> {
  const videoId = parseYouTubeVideoId(url);
  const defaultThumbnail = videoId
    ? `https://img.youtube.com/vi/${encodeURIComponent(videoId)}/maxresdefault.jpg`
    : null;
  const fallbackTitle = videoId ? `YouTube Video (${videoId})` : "YouTube Video";

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    const res = await fetch(oembedUrl, {
      signal: AbortSignal.timeout(4000),
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    });

    if (res.ok) {
      const data = (await res.json()) as {
        title?: unknown;
        author_name?: unknown;
        author_url?: unknown;
        thumbnail_url?: unknown;
      };
      const authorName =
        typeof data.author_name === "string" && data.author_name.trim()
          ? data.author_name.trim().slice(0, 200)
          : null;
      const title =
        typeof data.title === "string" && data.title.trim()
          ? data.title.trim().slice(0, 300)
          : fallbackTitle;
      return {
        url,
        domain,
        title,
        description: authorName ? `Video by ${authorName}` : "YouTube video",
        type: "youtube",
        thumbnailUrl:
          (typeof data.thumbnail_url === "string" ? toHttpUrl(data.thumbnail_url) : null) ||
          defaultThumbnail,
        faviconUrl: defaultFavicon,
        author: authorName ?? "YouTube",
        // oEmbed does not expose duration; leave it unknown instead of faking one.
        duration: null,
        durationIsEstimate: false,
        extra: {
          videoId: videoId ?? undefined,
          authorUrl: typeof data.author_url === "string" ? data.author_url : undefined,
        },
      };
    }
    console.warn(`YouTube oEmbed returned ${res.status}; using fallback metadata`);
  } catch (err) {
    console.warn("YouTube oEmbed fetch failed, using fallback:", err);
  }

  return {
    url,
    domain,
    title: fallbackTitle,
    description: "Watch on YouTube",
    type: "youtube",
    thumbnailUrl: defaultThumbnail,
    faviconUrl: defaultFavicon,
    author: "YouTube",
    duration: null,
    durationIsEstimate: false,
    extra: { videoId: videoId ?? undefined },
  };
}

function githubApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": "Lumora-App",
    Accept: "application/vnd.github.v3+json",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

// GitHub Extractor
async function extractGitHubMetadata(
  url: string,
  domain: string,
  defaultFavicon: string
): Promise<ExtractedMetadata> {
  const repoRef = parseGitHubRepo(url);

  // If URL points to a repository (owner/repo)
  if (repoRef) {
    const { owner, repo } = repoRef;
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const fallbackThumbnail = `https://opengraph.githubassets.com/1/${encodedOwner}/${encodedRepo}`;
    const fallback = (): ExtractedMetadata => ({
      url,
      domain,
      title: `${owner}/${repo}`,
      description: "GitHub repository",
      type: "github",
      thumbnailUrl: fallbackThumbnail,
      faviconUrl: defaultFavicon,
      author: owner,
      stars: null,
      language: null,
      duration: null,
      durationIsEstimate: false,
    });

    try {
      // Public GitHub API; GITHUB_TOKEN raises the rate limit when available.
      const apiRes = await fetch(`https://api.github.com/repos/${encodedOwner}/${encodedRepo}`, {
        headers: githubApiHeaders(),
        signal: AbortSignal.timeout(4000),
      });

      if (apiRes.ok) {
        const repoData = (await apiRes.json()) as {
          description?: unknown;
          stargazers_count?: unknown;
          language?: unknown;
          owner?: { login?: unknown; avatar_url?: unknown };
        };
        const ownerLogin =
          typeof repoData.owner?.login === "string" && repoData.owner.login
            ? repoData.owner.login
            : owner;
        const avatarUrl =
          typeof repoData.owner?.avatar_url === "string"
            ? toHttpUrl(repoData.owner.avatar_url)
            : null;
        const stars =
          typeof repoData.stargazers_count === "number" &&
          Number.isFinite(repoData.stargazers_count)
            ? Math.max(0, Math.trunc(repoData.stargazers_count))
            : null;
        const language =
          typeof repoData.language === "string" && repoData.language
            ? repoData.language.slice(0, 50)
            : null;
        const description =
          typeof repoData.description === "string" && repoData.description.trim()
            ? repoData.description.trim().slice(0, 500)
            : "GitHub repository";

        return {
          url,
          domain,
          title: `${owner}/${repo}`,
          description,
          type: "github",
          thumbnailUrl: avatarUrl || fallbackThumbnail,
          faviconUrl: defaultFavicon,
          author: ownerLogin,
          stars,
          language,
          duration: null,
          durationIsEstimate: false,
        };
      }

      if (apiRes.status === 403 || apiRes.status === 429) {
        // Bad/missing credentials or exhausted quota: degrade gracefully.
        const remaining = apiRes.headers.get("x-ratelimit-remaining");
        const reset = apiRes.headers.get("x-ratelimit-reset");
        console.warn(
          `GitHub API unavailable (status ${apiRes.status}` +
            `${remaining ? `, remaining ${remaining}` : ""}` +
            `${reset ? `, reset ${reset}` : ""}); using fallback metadata`
        );
      }
    } catch (err) {
      console.warn("GitHub API fetch failed, using fallback:", err);
    }

    return fallback();
  }

  return extractGeneralMetadata(url, domain, defaultFavicon, "github");
}

// Reddit Extractor
async function extractRedditMetadata(
  url: string,
  domain: string,
  defaultFavicon: string
): Promise<ExtractedMetadata> {
  try {
    const oembedUrl = `https://www.reddit.com/oembed?url=${encodeURIComponent(url)}`;
    const res = await fetch(oembedUrl, {
      signal: AbortSignal.timeout(4000),
      headers: { "User-Agent": "Lumora-App/1.0" },
    });

    if (res.ok) {
      const data = (await res.json()) as {
        title?: unknown;
        author_name?: unknown;
        thumbnail_url?: unknown;
      };
      const authorName =
        typeof data.author_name === "string" && data.author_name.trim()
          ? data.author_name.trim().slice(0, 200)
          : null;
      return {
        url,
        domain,
        title:
          typeof data.title === "string" && data.title.trim()
            ? data.title.trim().slice(0, 300)
            : "Reddit Post",
        description: authorName
          ? `Discussion by u/${authorName.replace(/^u\//i, "")}`
          : "Reddit discussion",
        type: "reddit",
        thumbnailUrl:
          typeof data.thumbnail_url === "string" ? toHttpUrl(data.thumbnail_url) : null,
        faviconUrl: defaultFavicon,
        author: authorName ?? "Reddit",
        duration: null,
        durationIsEstimate: false,
      };
    }
    console.warn(`Reddit oEmbed returned ${res.status}; using page metadata`);
  } catch (err) {
    console.warn("Reddit oEmbed fetch failed:", err);
  }

  return extractGeneralMetadata(url, domain, defaultFavicon, "reddit");
}

// General OpenGraph & HTML Extractor
async function extractGeneralMetadata(
  url: string,
  domain: string,
  defaultFavicon: string,
  forcedType?: MetadataType
): Promise<ExtractedMetadata> {
  try {
    const res = await safeFetchText(url, {
      timeoutMs: 5000,
      maxBytes: 2_000_000,
      maxRedirects: 3,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });

    if (!res.ok) {
      return fallbackMetadata(url, domain, defaultFavicon, forcedType);
    }

    const html = res.text;
    const $ = cheerio.load(html);

    const title =
      $('meta[property="og:title"]').attr("content") ||
      $('meta[name="twitter:title"]').attr("content") ||
      $("title").text().trim() ||
      domain;

    const description =
      $('meta[property="og:description"]').attr("content") ||
      $('meta[name="twitter:description"]').attr("content") ||
      $('meta[name="description"]').attr("content") ||
      "";

    // Only http/https image URLs are persisted/rendered.
    const ogImage = resolveHttpUrl(
      $('meta[property="og:image"]').attr("content") ||
        $('meta[name="twitter:image"]').attr("content"),
      url
    );

    const favicon =
      resolveHttpUrl($('link[rel="icon"]').attr("href"), url) ||
      resolveHttpUrl($('link[rel="shortcut icon"]').attr("href"), url) ||
      resolveHttpUrl($('link[rel="apple-touch-icon"]').attr("href"), url) ||
      defaultFavicon;

    const author =
      $('meta[name="author"]').attr("content") ||
      $('meta[property="article:author"]').attr("content") ||
      $('meta[property="og:site_name"]').attr("content") ||
      null;

    // Reading-time estimate based on visible text only (never scripts/styles).
    const body = $("body").clone();
    body.find("script, style, noscript, svg, template").remove();
    const bodyText = body.text().replace(/\s+/g, " ").trim();
    const wordCount = bodyText ? bodyText.split(" ").length : 0;
    const estimatedMinutes = estimateReadingMinutes(bodyText);

    const contentType: MetadataType =
      forcedType || (ogImage || wordCount > 500 ? "article" : "website");

    return {
      url,
      domain,
      title: title.slice(0, 300),
      description: description.slice(0, 2000),
      type: contentType,
      thumbnailUrl: ogImage,
      faviconUrl: favicon,
      author: author ? author.slice(0, 200) : null,
      duration: estimatedMinutes,
      durationIsEstimate: estimatedMinutes !== null,
    };
  } catch (err) {
    console.warn("General metadata scrape failed, using fallback:", err);
    return fallbackMetadata(url, domain, defaultFavicon, forcedType);
  }
}

/** Deterministic metadata that never performs network requests. */
function offlineMetadata(
  url: string,
  domain: string,
  defaultFavicon: string
): ExtractedMetadata {
  const host = normalizeHostname(new URL(url).hostname);
  const kind = classifyHost(host);

  if (kind === "youtube") {
    const videoId = parseYouTubeVideoId(url);
    return {
      url,
      domain,
      title: videoId ? `YouTube Video (${videoId})` : "YouTube Video",
      description: "Watch on YouTube",
      type: "youtube",
      thumbnailUrl: videoId
        ? `https://img.youtube.com/vi/${encodeURIComponent(videoId)}/maxresdefault.jpg`
        : null,
      faviconUrl: defaultFavicon,
      author: "YouTube",
      duration: null,
      durationIsEstimate: false,
      extra: { videoId: videoId ?? undefined },
    };
  }

  if (kind === "github") {
    const repoRef = parseGitHubRepo(url);
    if (repoRef) {
      const { owner, repo } = repoRef;
      return {
        url,
        domain,
        title: `${owner}/${repo}`,
        description: "GitHub repository",
        type: "github",
        thumbnailUrl: `https://opengraph.githubassets.com/1/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
        faviconUrl: defaultFavicon,
        author: owner,
        stars: null,
        language: null,
        duration: null,
        durationIsEstimate: false,
      };
    }
    return fallbackMetadata(url, domain, defaultFavicon, "github");
  }

  if (kind === "reddit") {
    return {
      url,
      domain,
      title: "Reddit Post",
      description: "Reddit discussion",
      type: "reddit",
      thumbnailUrl: null,
      faviconUrl: defaultFavicon,
      author: "Reddit",
      duration: null,
      durationIsEstimate: false,
    };
  }

  return fallbackMetadata(url, domain, defaultFavicon);
}

function fallbackMetadata(
  url: string,
  domain: string,
  defaultFavicon: string,
  type?: MetadataType
): ExtractedMetadata {
  // Graceful fallback allows user to manually edit
  let title = domain;
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.split("/").filter(Boolean).pop();
    if (pathname) {
      title = pathname.replace(/[-_]/g, " ").replace(/\.\w+$/, "");
      title = title.charAt(0).toUpperCase() + title.slice(1);
    }
  } catch {}

  return {
    url,
    domain,
    title: title.slice(0, 300),
    description: "",
    type: type || "website",
    thumbnailUrl: null,
    faviconUrl: defaultFavicon,
    duration: null,
    durationIsEstimate: false,
  };
}
