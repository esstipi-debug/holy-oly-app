import { defineConfig } from "vitest/config";

// Integration tests only. Run via the db-verify orchestrator (embedded Postgres, or the external
// Postgres in VERIFY_DATABASE_URL) or against any reachable Postgres with DATABASE_URL set.
export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.int.test.ts"],
    pool: "forks",
    fileParallelism: false,
    // The public-demo read-only gate (server.ts) treats the SEEDED coach/Kevin accounts as demo
    // accounts by default (DEMO_*_EMAIL ?? SEED_*_EMAIL ?? coach@/kevin@holyoly.dev) and answers
    // every write from them with 403 demo_read_only. Most suites log in as those seeded accounts
    // and write, so by default the demo identities point at addresses that don't exist; the two
    // demo suites (auth/demo-login, auth/demo-readonly) opt back in to the seeded accounts.
    env: {
      DEMO_COACH_EMAIL: "demo-coach@invalid.test",
      DEMO_ATLETA_EMAIL: "demo-atleta@invalid.test",
    },
  },
});
