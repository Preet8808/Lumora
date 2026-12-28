import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lookupMock = vi.hoisted(() => vi.fn());

vi.mock("node:dns/promises", () => ({
  lookup: lookupMock,
}));

import {
  classifyHost,
  estimateReadingMinutes,
  extractMetadata,
  isHostOrSubdomain,
  parseGitHubRepo,
  parseYouTubeVideoId,
  READING_TIME_MIN_WORDS,
} from "./extractor";

const fetchMock = vi.fn();

beforeEach(() => {
  lookupMock.mockReset();
  lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  delete process.env.GITHUB_TOKEN;
  delete process.env.METADATA_OFFLINE;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.GITHUB_TOKEN;
  delete process.env.METADATA_OFFLINE;
});

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function words(count: number): string {
  return Array.from({ length: count }, (_, i) => `word${i}`).join(" ");
}

describe("host matching", () => {
  it("matches exact hosts and subdomains only", () => {
    expect(isHostOrSubdomain("youtube.com", "youtube.com")).toBe(true);
    expect(isHostOrSubdomain("www.youtube.com", "youtube.com")).toBe(true);
    expect(isHostOrSubdomain("m.youtube.com", "youtube.com")).toBe(true);
    expect(isHostOrSubdomain("YOUTUBE.COM", "youtube.com")).toBe(true);
    expect(isHostOrSubdomain("youtube.com.", "youtube.com")).toBe(true);

    expect(isHostOrSubdomain("youtube.com.evil.com", "youtube.com")).toBe(false);
    expect(isHostOrSubdomain("notyoutube.com", "youtube.com")).toBe(false);
    expect(isHostOrSubdomain("evil-youtube.com", "youtube.com")).toBe(false);
    expect(isHostOrSubdomain("", "youtube.com")).toBe(false);
  });

  it("classifies hosts without being fooled by suffix/prefix spoofs", () => {
    for (const host of ["youtube.com", "www.youtube.com", "music.youtube.com", "youtu.be", "www.youtu.be"]) {
      expect(classifyHost(host)).toBe("youtube");
    }
    for (const host of ["github.com", "www.github.com", "gist.github.com"]) {
      expect(classifyHost(host)).toBe("github");
    }
    for (const host of ["reddit.com", "www.reddit.com", "old.reddit.com", "np.reddit.com"]) {
      expect(classifyHost(host)).toBe("reddit");
    }
    for (const host of [
      "youtube.com.evil.com",
      "youtu.be.evil.com",
      "github.com.evil.com",
      "reddit.com.evil.com",
      "notyoutube.com",
      "example.com",
      "",
    ]) {
      expect(classifyHost(host)).toBe("other");
    }
  });
});

describe("parseYouTubeVideoId", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/abcdefghijk", "abcdefghijk"],
    ["https://www.youtube.com/live/abcdefghijk?feature=share", "abcdefghijk"],
    ["https://www.youtube.com/embed/abcdefghijk", "abcdefghijk"],
    ["https://www.youtube.com/embed/abcdefghijk?start=10", "abcdefghijk"],
    ["https://youtu.be/abcdefghijk", "abcdefghijk"],
    ["https://youtu.be/abcdefghijk?t=30", "abcdefghijk"],
  ])("parses %s", (url, expected) => {
    expect(parseYouTubeVideoId(url)).toBe(expected);
  });

  it.each([
    "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
    "https://notyoutube.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/watch?v=videoseries",
    "https://www.youtube.com/embed/videoseries?list=PL123",
    "https://www.youtube.com/",
    "https://example.com/watch?v=dQw4w9WgXcQ",
    "not a url",
  ])("returns null for %s", (url) => {
    expect(parseYouTubeVideoId(url)).toBeNull();
  });
});

describe("parseGitHubRepo", () => {
  it.each([
    ["https://github.com/facebook/react", { owner: "facebook", repo: "react" }],
    ["https://www.github.com/vercel/next.js", { owner: "vercel", repo: "next.js" }],
    ["https://github.com/facebook/react/issues/123", { owner: "facebook", repo: "react" }],
    ["https://github.com/facebook/react/tree/main/packages", { owner: "facebook", repo: "react" }],
    ["https://github.com/facebook/react.git", { owner: "facebook", repo: "react" }],
    ["https://github.com/a/b", { owner: "a", repo: "b" }],
  ])("parses %s", (url, expected) => {
    expect(parseGitHubRepo(url)).toEqual(expected);
  });

  it.each([
    "https://github.com/",
    "https://github.com/facebook",
    "https://github.com/settings/profile",
    "https://github.com/topics/react",
    "https://github.com/orgs/vercel/repositories",
    "https://github.com/users/foo",
    "https://github.com/explore",
    "https://github.com/notifications",
    "https://github.com/marketplace",
    "https://github.com/codespaces",
    "https://github.com/sponsors",
    "https://github.com.evil.com/facebook/react",
    "https://gist.github.com/facebook/react",
    "https://example.com/facebook/react",
  ])("rejects non-repository route %s", (url) => {
    expect(parseGitHubRepo(url)).toBeNull();
  });
});

describe("estimateReadingMinutes", () => {
  it("returns null for empty or short content", () => {
    expect(estimateReadingMinutes("")).toBeNull();
    expect(estimateReadingMinutes("   \n\t ")).toBeNull();
    expect(estimateReadingMinutes(words(READING_TIME_MIN_WORDS - 1))).toBeNull();
  });

  it("estimates from word count at 200 wpm and clamps to 1..60", () => {
    expect(estimateReadingMinutes(words(READING_TIME_MIN_WORDS))).toBe(1);
    expect(estimateReadingMinutes(words(400))).toBe(2);
    expect(estimateReadingMinutes(words(1000))).toBe(5);
    expect(estimateReadingMinutes(words(100_000))).toBe(60);
  });
});

describe("extractMetadata — specialized hosts", () => {
  it("extracts YouTube metadata with unknown duration (never a fake 15 min)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        title: "Never Gonna Give You Up",
        author_name: "Rick Astley",
        author_url: "https://www.youtube.com/@RickAstleyYT",
        thumbnail_url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
      })
    );

    const metadata = await extractMetadata("https://youtu.be/dQw4w9WgXcQ?t=5");

    expect(metadata.type).toBe("youtube");
    expect(metadata.title).toBe("Never Gonna Give You Up");
    expect(metadata.author).toBe("Rick Astley");
    expect(metadata.duration).toBeNull();
    expect(metadata.durationIsEstimate).toBe(false);
    expect(metadata.extra?.videoId).toBe("dQw4w9WgXcQ");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("https://www.youtube.com/oembed?url=");
  });

  it("falls back gracefully when YouTube oEmbed fails (duration stays null)", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, 500));

    const metadata = await extractMetadata("https://www.youtube.com/shorts/abcdefghijk");

    expect(metadata.type).toBe("youtube");
    expect(metadata.title).toBe("YouTube Video (abcdefghijk)");
    expect(metadata.description).toBe("Watch on YouTube");
    expect(metadata.duration).toBeNull();
    expect(metadata.durationIsEstimate).toBe(false);
  });

  it("does not treat a spoofed youtube host as YouTube", async () => {
    fetchMock.mockResolvedValue(htmlResponse("<html><head><title>Spoof page</title></head><body>hi</body></html>"));

    const metadata = await extractMetadata("https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ");

    expect(metadata.type).toBe("website");
    expect(metadata.title).toBe("Spoof page");
    expect(metadata.duration).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ"
    );
    expect(fetchMock.mock.calls[0][0]).not.toContain("youtube.com/oembed");
  });

  it("extracts GitHub repo metadata and sends GITHUB_TOKEN when configured", async () => {
    process.env.GITHUB_TOKEN = "ghp_test_token";
    fetchMock.mockResolvedValue(
      jsonResponse({
        description: "The library for web and native user interfaces.",
        stargazers_count: 230_000,
        language: "JavaScript",
        owner: { login: "facebook", avatar_url: "https://avatars.githubusercontent.com/u/69631" },
      })
    );

    const metadata = await extractMetadata("https://github.com/facebook/react/issues/1");

    expect(metadata.type).toBe("github");
    expect(metadata.title).toBe("facebook/react");
    expect(metadata.stars).toBe(230_000);
    expect(metadata.language).toBe("JavaScript");
    expect(metadata.author).toBe("facebook");
    expect(metadata.duration).toBeNull();
    expect(metadata.durationIsEstimate).toBe(false);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.github.com/repos/facebook/react");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer ghp_test_token");
  });

  it("omits Authorization when GITHUB_TOKEN is unset", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ description: "x", stargazers_count: 1 }));

    await extractMetadata("https://github.com/facebook/react");

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it.each([403, 429])(
    "degrades gracefully on GitHub %s (rate limit) without throwing",
    async (status) => {
      fetchMock.mockResolvedValue(
        jsonResponse(
          { message: "API rate limit exceeded" },
          status,
          { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1800000000" }
        )
      );

      const metadata = await extractMetadata("https://github.com/facebook/react");

      expect(metadata.type).toBe("github");
      expect(metadata.title).toBe("facebook/react");
      expect(metadata.description).toBe("GitHub repository");
      expect(metadata.author).toBe("facebook");
      expect(metadata.thumbnailUrl).toBe("https://opengraph.githubassets.com/1/facebook/react");
      expect(metadata.stars).toBeNull();
      expect(metadata.language).toBeNull();
      expect(metadata.duration).toBeNull();
      expect(metadata.durationIsEstimate).toBe(false);
      expect(console.warn).toHaveBeenCalled();
    }
  );

  it("treats GitHub non-repo routes as page metadata, not repositories", async () => {
    fetchMock.mockResolvedValue(
      htmlResponse(
        "<html><head><title>Topics on GitHub</title><meta name='description' content='Browse topics'></head><body>short</body></html>"
      )
    );

    const metadata = await extractMetadata("https://github.com/topics/react");

    expect(metadata.type).toBe("github");
    expect(metadata.title).toBe("Topics on GitHub");
    expect(metadata.duration).toBeNull();
    expect(metadata.durationIsEstimate).toBe(false);
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://github.com/topics/react");
  });

  it("extracts Reddit metadata for old.reddit.com with null duration", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        title: "A thoughtful post",
        author_name: "u/some_user",
        thumbnail_url: "https://b.thumbs.redditmedia.com/x.jpg",
      })
    );

    const metadata = await extractMetadata(
      "https://old.reddit.com/r/programming/comments/abc123/a_thoughtful_post/"
    );

    expect(metadata.type).toBe("reddit");
    expect(metadata.domain).toBe("old.reddit.com");
    expect(metadata.title).toBe("A thoughtful post");
    expect(metadata.description).toBe("Discussion by u/some_user");
    expect(metadata.duration).toBeNull();
    expect(metadata.durationIsEstimate).toBe(false);
    expect(String(fetchMock.mock.calls[0][0])).toContain("https://www.reddit.com/oembed?url=");
  });
});

describe("extractMetadata — general HTML", () => {
  it("labels reading-time estimates for substantial articles", async () => {
    const body = `<html><head>
      <title>Fallback title</title>
      <meta property="og:title" content="Deep Dive Article" />
      <meta property="og:description" content="An in-depth article" />
      <meta property="og:image" content="/images/hero.png" />
      <meta name="author" content="Jane Writer" />
      <link rel="icon" href="/favicon.ico" />
    </head><body><article><p>${words(1000)}</p></article></body></html>`;
    fetchMock.mockResolvedValue(htmlResponse(body));

    const metadata = await extractMetadata("https://example.com/blog/deep-dive");

    expect(metadata.type).toBe("article");
    expect(metadata.title).toBe("Deep Dive Article");
    expect(metadata.description).toBe("An in-depth article");
    expect(metadata.author).toBe("Jane Writer");
    expect(metadata.thumbnailUrl).toBe("https://example.com/images/hero.png");
    expect(metadata.faviconUrl).toBe("https://example.com/favicon.ico");
    expect(metadata.duration).toBe(5);
    expect(metadata.durationIsEstimate).toBe(true);
  });

  it("returns null duration (not an estimate) for short pages and app shells", async () => {
    const body = `<html><head><title>Short Page</title></head><body><main>${words(40)}</main></body></html>`;
    fetchMock.mockResolvedValue(htmlResponse(body));

    const metadata = await extractMetadata("https://example.com/short");

    expect(metadata.type).toBe("website");
    expect(metadata.title).toBe("Short Page");
    expect(metadata.duration).toBeNull();
    expect(metadata.durationIsEstimate).toBe(false);
  });

  it("excludes script/style text from reading-time word counts", async () => {
    const body = `<html><head><title>Script Heavy</title><script>${words(2000)}</script>
      <style>${words(2000)}</style></head><body><p>${words(150)}</p></body></html>`;
    fetchMock.mockResolvedValue(htmlResponse(body));

    const metadata = await extractMetadata("https://example.com/scripts");

    expect(metadata.duration).toBe(1);
    expect(metadata.durationIsEstimate).toBe(true);
  });

  it("falls back deterministically when the page cannot be fetched", async () => {
    fetchMock.mockResolvedValue(htmlResponse("error", 503));

    const metadata = await extractMetadata("https://example.com/some-blog_post");

    expect(metadata.type).toBe("website");
    expect(metadata.title).toBe("Some blog post");
    expect(metadata.description).toBe("");
    expect(metadata.duration).toBeNull();
    expect(metadata.durationIsEstimate).toBe(false);
  });
});

describe("extractMetadata — offline mode", () => {
  it("never performs outbound fetches when METADATA_OFFLINE=true", async () => {
    process.env.METADATA_OFFLINE = "true";

    const github = await extractMetadata("https://github.com/facebook/react");
    expect(github.type).toBe("github");
    expect(github.title).toBe("facebook/react");
    expect(github.duration).toBeNull();
    expect(github.durationIsEstimate).toBe(false);

    const youtube = await extractMetadata("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(youtube.type).toBe("youtube");
    expect(youtube.title).toBe("YouTube Video (dQw4w9WgXcQ)");
    expect(youtube.duration).toBeNull();

    const reddit = await extractMetadata("https://www.reddit.com/r/test/comments/x/y/");
    expect(reddit.type).toBe("reddit");
    expect(reddit.duration).toBeNull();

    const article = await extractMetadata("https://example.com/articles/hello-world");
    expect(article.type).toBe("website");
    expect(article.title).toBe("Hello world");
    expect(article.duration).toBeNull();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still enforces SSRF validation in offline mode", async () => {
    process.env.METADATA_OFFLINE = "true";
    await expect(extractMetadata("http://127.0.0.1:8080/internal")).rejects.toThrow(
      /Private|loopback|blocked/i
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
