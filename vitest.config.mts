import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // PGlite integration tests spin up an in-process Postgres (DDL, migrations,
    // seeds); under CI load a single test can exceed the 5s default.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
