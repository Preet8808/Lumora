import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { URL } from "node:url";

const DNS_LOOKUP_TIMEOUT_MS = 3000;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".localdomain",
  ".internal",
  ".home.arpa",
  ".lan",
  ".intranet",
  ".corp",
];

export interface SafeUrlResult {
  safe: boolean;
  reason?: string;
  url?: URL;
}

function isBlockedIPv4(octets: number[]): boolean {
  const [a, b, c] = octets;

  // 0.0.0.0/8 ("this network"), 10.0.0.0/8 private, 127.0.0.0/8 loopback
  if (a === 0 || a === 10 || a === 127) return true;
  // 100.64.0.0/10 carrier-grade NAT
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 169.254.0.0/16 link-local incl. cloud metadata 169.254.169.254
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 private
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 0) return true;
  // 192.0.2.0/24 documentation
  if (a === 192 && b === 0 && c === 2) return true;
  // 192.168.0.0/16 private
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 benchmarking, 198.51.100.0/24 documentation
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  // 203.0.113.0/24 documentation
  if (a === 203 && b === 0 && c === 113) return true;
  // 224.0.0.0/4 multicast and 240.0.0.0/4 reserved incl. 255.255.255.255
  if (a >= 224) return true;

  return false;
}

interface IPv6Parts {
  hextets: number[];
}

/** Parses an IPv6 literal (optionally containing an embedded IPv4 tail). */
function parseIPv6(input: string): IPv6Parts | null {
  let value = input.toLowerCase();
  if (value.startsWith("[") && value.endsWith("]")) {
    value = value.slice(1, -1);
  }
  // Zone identifiers (fe80::1%eth0) are not valid in public URLs.
  if (value.includes("%") || !value.includes(":")) return null;

  // Convert a trailing dotted-quad IPv4 into two hextets.
  const lastColon = value.lastIndexOf(":");
  const tail = value.slice(lastColon + 1);
  if (tail.includes(".")) {
    if (isIP(tail) !== 4) return null;
    const octets = tail.split(".").map((part) => Number(part));
    const hi = (octets[0] << 8) | octets[1];
    const lo = (octets[2] << 8) | octets[3];
    value = `${value.slice(0, lastColon + 1)}${hi.toString(16)}:${lo.toString(16)}`;
  }

  const halves = value.split("::");
  if (halves.length > 2) return null;

  const parseGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const groups = part.split(":");
    const result: number[] = [];
    for (const group of groups) {
      if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
      result.push(parseInt(group, 16));
    }
    return result;
  };

  let hextets: number[];
  if (halves.length === 2) {
    const left = parseGroups(halves[0]);
    const right = parseGroups(halves[1]);
    if (!left || !right) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    hextets = [...left, ...new Array<number>(missing).fill(0), ...right];
  } else {
    const groups = parseGroups(halves[0]);
    if (!groups || groups.length !== 8) return null;
    hextets = groups;
  }

  return { hextets };
}

function embeddedIPv4Blocked(hi: number, lo: number): boolean {
  return isBlockedIPv4([hi >> 8, hi & 0xff, lo >> 8, lo & 0xff]);
}

function isBlockedIPv6(hextets: number[]): boolean {
  const [h0, h1, h2, h3, h4, h5, h6, h7] = hextets;

  // Unspecified ::
  if (hextets.every((h) => h === 0)) return true;
  // Loopback ::1
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0 && h6 === 0 && h7 === 1) {
    return true;
  }
  // IPv4-mapped ::ffff:a.b.c.d
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0xffff) {
    return embeddedIPv4Blocked(h6, h7);
  }
  // IPv4-compatible (deprecated) ::a.b.c.d — always unsafe.
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0 && (h6 !== 0 || h7 > 1)) {
    return true;
  }
  // NAT64 well-known prefix 64:ff9b::/96 embeds an IPv4 address.
  if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
    return embeddedIPv4Blocked(h6, h7);
  }
  // 6to4 (2002::/16) and Teredo (2001:0::/32) tunneling prefixes.
  if (h0 === 0x2002) return true;
  if (h0 === 0x2001 && h1 === 0) return true;
  // Documentation range 2001:db8::/32.
  if (h0 === 0x2001 && h1 === 0x0db8) return true;
  // Unique local fc00::/7
  if ((h0 & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((h0 & 0xffc0) === 0xfe80) return true;
  // Deprecated site-local fec0::/10
  if ((h0 & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((h0 & 0xff00) === 0xff00) return true;

  // Only global unicast (2000::/3) is allowed beyond this point.
  return (h0 & 0xe000) !== 0x2000;
}

/**
 * Returns true when the IP literal is private, loopback, link-local, reserved
 * or otherwise unsuitable as an SSRF target. Unknown inputs are treated as
 * blocked (fail closed).
 */
export function isBlockedAddress(ip: string): boolean {
  const trimmed = ip.trim();
  const version = isIP(trimmed);

  if (version === 4) {
    const octets = trimmed.split(".").map((part) => Number(part));
    if (octets.length !== 4 || octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
      return true;
    }
    return isBlockedIPv4(octets);
  }

  if (version === 6) {
    const parsed = parseIPv6(trimmed);
    if (!parsed) return true;
    return isBlockedIPv6(parsed.hextets);
  }

  return true;
}

function isBlockedHostname(hostname: string): boolean {
  if (BLOCKED_HOSTNAMES.has(hostname)) return true;
  return BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}

async function resolveHostnames(hostname: string): Promise<string[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const lookupPromise = lookup(hostname, { all: true, verbatim: true });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("DNS lookup timed out")), DNS_LOOKUP_TIMEOUT_MS);
    });
    const records = await Promise.race([lookupPromise, timeoutPromise]);
    return records.map((record) => record.address);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Validates that a URL is safe to fetch server-side. Checks the protocol,
 * embedded credentials, hostname blocklist, literal IP classification and
 * ALL resolved DNS addresses (IPv4 and IPv6).
 *
 * Note: validation happens before the request; redirects must be re-validated
 * by the fetcher (see safeFetchText).
 */
export async function isSafeUrl(urlString: string): Promise<SafeUrlResult> {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return { safe: false, reason: "Malformed URL" };
  }

  // Only allow http and https protocols (blocks javascript:, data:, file:, etc.)
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { safe: false, reason: "Only HTTP and HTTPS URLs are supported" };
  }

  if (parsed.username || parsed.password) {
    return { safe: false, reason: "URLs containing credentials are not allowed" };
  }

  // WHATWG URL canonicalizes integer/hex/octal IPv4 forms (e.g. 2130706433 -> 127.0.0.1).
  let hostname = parsed.hostname.toLowerCase();
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    hostname = hostname.slice(1, -1);
  }
  hostname = hostname.replace(/\.$/, "");

  if (!hostname || hostname.length > 253) {
    return { safe: false, reason: "Invalid hostname" };
  }

  if (hostname.includes("%")) {
    return { safe: false, reason: "Zone identifiers are not allowed in URLs" };
  }

  // Literal IP address: classify directly (no DNS lookup).
  if (isIP(hostname) !== 0) {
    if (isBlockedAddress(hostname)) {
      return { safe: false, reason: "Private, loopback or reserved IP addresses are blocked" };
    }
    return { safe: true, url: parsed };
  }

  if (isBlockedHostname(hostname)) {
    return { safe: false, reason: "Internal and loopback hostnames are blocked" };
  }

  // Resolve the hostname and reject if ANY address is unsafe.
  let addresses: string[];
  try {
    addresses = await resolveHostnames(hostname);
  } catch {
    return { safe: false, reason: "Hostname could not be resolved" };
  }

  if (addresses.length === 0) {
    return { safe: false, reason: "Hostname could not be resolved" };
  }

  for (const address of addresses) {
    if (isBlockedAddress(address)) {
      return { safe: false, reason: "Hostname resolves to a private or reserved address" };
    }
  }

  return { safe: true, url: parsed };
}

/** Returns a URL only if it uses http/https; otherwise null. */
export function toHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
