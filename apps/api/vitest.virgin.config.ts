import { defineConfig } from "vitest/config";

// Virgin-DB invariant suite (*.virgin.test.ts). Runs against an unseeded Postgres
// (prisma migrate deploy only — zero seed.ts) via scripts/verify-virgin.ts or db-verify.ts.
export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.virgin.test.ts"],
    pool: "forks",
    fileParallelism: false,
    testTimeout: 60_000,
  },
});
