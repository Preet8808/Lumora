export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    try {
      const { assertServerEnv } = await import("./lib/env");
      assertServerEnv();
    } catch (error) {
      console.error(
        "Refusing to start: invalid server configuration —",
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }
}
