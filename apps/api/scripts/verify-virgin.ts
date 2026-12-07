/**
 * Virgin-DB verification: spins up a fresh EmbeddedPostgres cluster, applies ONLY
 * committed migrations (`prisma migrate deploy`, ZERO `seed.ts`), and runs the
 * `*.virgin.test.ts` static + stateful invariant suites against it.
 *
 * Run: env -u LD_LIBRARY_PATH pnpm --filter @holy-oly/api verify:virgin
 */
import EmbeddedPostgres from "embedded-postgres";
import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

const PORT = 5434;
const DB = "holyoly_virgin";
const DATA_DIR = "./.pgdata-verify-virgin";
const URL = `postgresql://holyoly:holyoly@localhost:${PORT}/${DB}?schema=public`;

function run(cmd: string, env: NodeJS.ProcessEnv): void {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { stdio: "inherit", env });
}

async function main(): Promise<void> {
  rmSync(DATA_DIR, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: "holyoly",
    password: "holyoly",
    port: PORT,
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });

  console.log("[verify:virgin] initialising embedded Postgres...");
  await pg.initialise();
  await pg.start();
  await pg.createDatabase(DB);
  console.log(`[verify:virgin] Virgin Postgres up on :${PORT}`);

  const env = { ...process.env, DATABASE_URL: URL };
  try {
    run("pnpm exec prisma migrate deploy", env);
    run("pnpm exec vitest run --config vitest.virgin.config.ts", env);
    console.log("\n✅ Virgin-DB invariants verified.");
  } finally {
    await pg.stop();
    rmSync(DATA_DIR, { recursive: true, force: true });
    console.log("[verify:virgin] Postgres stopped, data dir removed.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
