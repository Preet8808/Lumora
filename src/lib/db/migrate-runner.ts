import { loadCliEnv } from "./load-env";
import { runMigrations } from "./migrate";

loadCliEnv();

async function main() {
  console.log("Running Lumora database migrations...");
  try {
    const result = await runMigrations();
    console.log(`Migrations applied with ${result.driver} (${result.folder})`);
    process.exit(0);
  } catch (err) {
    console.error("Migration failed:", err);
    process.exit(1);
  }
}

main();
