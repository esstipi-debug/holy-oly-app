/**
 * Verification against a real Postgres: apply the committed migrations, seed, and run the
 * integration tests against it, then tear down. Two modes:
 *
 *  - Default (no Docker, no system Postgres): spins up a throwaway server via embedded-postgres,
 *    so Fase 1 can be verified end-to-end on any machine.
 *  - VERIFY_DATABASE_URL=postgresql://…: uses THAT server and starts nothing. CI sets it to a
 *    postgres:16 service container (same major as production) because the embedded Linux binary
 *    links against ICU 60, which current ubuntu runners no longer ship (initdb exits 127).
 *    ⚠️ The seed is a destructive reset: it wipes the target database. A dedicated variable (not
 *    DATABASE_URL) on purpose, so a developer's configured database is never wiped by accident —
 *    only point this at a disposable one.
 *
 * Run:  pnpm --filter @holy-oly/api verify
 */
import type EmbeddedPostgres from "embedded-postgres";
import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

const PORT = 5433;
const DB = "holyoly";
const DATA_DIR = "./.pgdata-verify";
const EMBEDDED_URL = `postgresql://holyoly:holyoly@localhost:${PORT}/${DB}?schema=public`;
const EXTERNAL_URL = process.env.VERIFY_DATABASE_URL?.trim() || undefined;

function run(cmd: string, env: NodeJS.ProcessEnv): void {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { stdio: "inherit", env });
}

/** Throwaway embedded server. Imported lazily so the external mode never loads the native binary. */
async function startEmbedded(): Promise<EmbeddedPostgres> {
  const { default: Embedded } = await import("embedded-postgres");
  rmSync(DATA_DIR, { recursive: true, force: true });
  const pg = new Embedded({
    databaseDir: DATA_DIR,
    user: "holyoly",
    password: "holyoly",
    port: PORT,
    persistent: false,
    // Force UTF8 to match production Postgres (the Windows host locale would otherwise
    // default the cluster to WIN1252, which can't store chars like U+2212 "−").
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });

  console.log("[verify] initialising embedded Postgres…");
  await pg.initialise();
  await pg.start();
  await pg.createDatabase(DB);
  console.log(`[verify] Postgres up on :${PORT}`);
  return pg;
}

async function main(): Promise<void> {
  let pg: EmbeddedPostgres | undefined;
  let url: string;
  if (EXTERNAL_URL) {
    url = EXTERNAL_URL; // never logged: it carries credentials
    console.log("[verify] using the external Postgres from VERIFY_DATABASE_URL (embedded server skipped)");
  } else {
    pg = await startEmbedded();
    url = EMBEDDED_URL;
  }

  const env = { ...process.env, DATABASE_URL: url };
  try {
    run("pnpm exec prisma migrate deploy", env);
    run("pnpm exec tsx prisma/seed.ts", env);
    run("pnpm exec vitest run --config vitest.int.config.ts", env);
    console.log(`\n✅ Fase 1 verified against a real Postgres (${pg ? "embedded" : "external"}).`);
  } finally {
    if (pg) {
      await pg.stop();
      rmSync(DATA_DIR, { recursive: true, force: true });
      console.log("[verify] Postgres stopped, data dir removed.");
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
