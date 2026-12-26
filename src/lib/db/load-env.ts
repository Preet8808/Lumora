import fs from "node:fs";

/**
 * Loads `.env.local` / `.env` for CLI scripts run with tsx (Next.js loads them
 * automatically, but plain tsx does not). Existing environment variables win.
 */
export function loadCliEnv(): void {
  const loadEnvFile = (process as unknown as { loadEnvFile?: (file: string) => void }).loadEnvFile;
  if (!loadEnvFile) return;

  for (const file of [".env.local", ".env"]) {
    if (!fs.existsSync(file)) continue;
    try {
      loadEnvFile(file);
    } catch {
      // Ignore malformed optional env files; callers report real config issues.
    }
  }
}
