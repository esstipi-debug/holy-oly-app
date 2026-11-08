import type EmbeddedPostgres from "embedded-postgres";
import { execSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { handle } from "./server-handle";

const HERE = dirname(fileURLToPath(import.meta.url)); // apps/api/e2e
const API_DIR = resolve(HERE, ".."); // apps/api
const WEB_DIST = resolve(API_DIR, "..", "web", "dist"); // apps/web/dist
const PG_PORT = 5436;
const APP_PORT = 8788;
const DATA_DIR = resolve(API_DIR, ".pgdata-e2e-browser");
const EMBEDDED_URL = `postgresql://holyoly:holyoly@127.0.0.1:${PG_PORT}/holyoly?schema=public`;
// Opt-in external Postgres (the nightly workflow points this at a postgres:16 service container:
// the embedded Linux binary needs ICU 60, which current ubuntu runners no longer ship).
// ⚠️ The seed wipes the target database — disposable databases only. Dedicated variable, not
// DATABASE_URL, so a configured dev database is never wiped by accident.
const EXTERNAL_URL = process.env.E2E_DATABASE_URL?.trim() || undefined;

/** Throwaway embedded server. Imported lazily so the external mode never loads the native binary. */
async function startEmbedded(): Promise<EmbeddedPostgres> {
  const { default: Embedded } = await import("embedded-postgres");
  rmSync(DATA_DIR, { recursive: true, force: true });
  const pg = new Embedded({
    databaseDir: DATA_DIR,
    user: "holyoly",
    password: "holyoly",
    port: PG_PORT,
    persistent: false,
    // Host locale (es-CL) would default the cluster to WIN1252 and break on chars like "−".
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("holyoly");
  return pg;
}

export default async function globalSetup(): Promise<void> {
  if (!existsSync(WEB_DIST)) {
    throw new Error(
      `[e2e] Falta ${WEB_DIST}. Corré: VITE_API_ENABLED=true pnpm --filter @holy-oly/web build`,
    );
  }

  const pg = EXTERNAL_URL ? undefined : await startEmbedded();
  const dbUrl = EXTERNAL_URL ?? EMBEDDED_URL;

  const env = { ...process.env, DATABASE_URL: dbUrl };
  try {
    execSync("pnpm exec prisma migrate deploy", { cwd: API_DIR, env, stdio: "inherit" });
    execSync("pnpm exec tsx prisma/seed.ts", { cwd: API_DIR, env, stdio: "inherit" });

    // Same-origin single-service mode. NOT production: the session cookie is `secure` in prod and
    // would not travel over http → login would fail (same reason local-app.mjs deletes NODE_ENV).
    process.env.DATABASE_URL = dbUrl;
    process.env.SERVE_WEB = "true";
    process.env.WEB_DIST_PATH = WEB_DIST;
    delete process.env.NODE_ENV;

    // Dynamic import AFTER DATABASE_URL is set above: a top-level import of ../src/server would
    // initialise the Prisma client before the env is in place, pointing it at the wrong DB.
    const { buildServer } = await import("../src/server");
    const app = buildServer();
    await app.listen({ port: APP_PORT, host: "127.0.0.1" });
    handle.app = app;
    if (pg) {
      handle.pg = pg;
      handle.dataDir = DATA_DIR;
    }
  } catch (err) {
    // Playwright won't call globalTeardown if globalSetup throws → stop the embedded PG here so we
    // don't orphan it (an external server is not ours to stop).
    if (pg) {
      await pg.stop().catch(() => undefined);
      rmSync(DATA_DIR, { recursive: true, force: true });
    }
    throw err;
  }
}
