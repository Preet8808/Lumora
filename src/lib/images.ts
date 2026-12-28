/**
 * Allowlist of remote hosts that may go through next/image optimization.
 * Kept in sync with `images.remotePatterns` in next.config.ts (which imports
 * this array directly). Thumbnails from any other host fall back to a plain
 * <img> with the same error fallback, so arbitrary saved URLs still render.
 */
export interface RemoteImagePattern {
  protocol: "https";
  hostname: string;
  pathname?: string;
}

export const REMOTE_IMAGE_PATTERNS: RemoteImagePattern[] = [
  { protocol: "https", hostname: "images.unsplash.com" },
  { protocol: "https", hostname: "img.youtube.com" },
  { protocol: "https", hostname: "i.ytimg.com" },
  { protocol: "https", hostname: "avatars.githubusercontent.com" },
  { protocol: "https", hostname: "opengraph.githubassets.com" },
  { protocol: "https", hostname: "preview.redd.it" },
  { protocol: "https", hostname: "external-preview.redd.it" },
  { protocol: "https", hostname: "i.redd.it" },
  { protocol: "https", hostname: "styles.redditmedia.com" },
  { protocol: "https", hostname: "www.google.com", pathname: "/s2/favicons" },
];

/** Same-origin asset paths (e.g. `/demo/thumb.svg`) render directly via `<img>`. */
export function isLocalImagePath(url: string | null | undefined): boolean {
  return !!url && url.startsWith("/") && !url.startsWith("//");
}

export function isOptimizableImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    return REMOTE_IMAGE_PATTERNS.some((pattern) => {
      if (pattern.hostname !== parsed.hostname) return false;
      if (pattern.protocol !== "https") return false;
      return !pattern.pathname || pattern.pathname === parsed.pathname;
    });
  } catch {
    return false;
  }
}
