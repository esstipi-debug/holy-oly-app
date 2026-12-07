import { defineConfig, devices, chromium } from "@playwright/test";
import { existsSync } from "node:fs";

const defaultChrome = chromium.executablePath();
const fallbackChrome = existsSync(defaultChrome)
  ? undefined
  : ["/opt/ms-playwright/chromium-1255/chrome-linux64/chrome", "/usr/bin/google-chrome"].find((p) => existsSync(p));

// Full-lifecycle E2E against a virgin Postgres DB + real SERVE_WEB=true build (no seed.ts).
// Manages its own EmbeddedPostgres + Fastify server cleanly via test.beforeAll/afterAll.
export default defineConfig({
  testDir: "./e2e",
  testMatch: ["**/lifecycle.spec.ts"],
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 120_000,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:8789",
    trace: "retain-on-failure",
    launchOptions: {
      ...(fallbackChrome ? { executablePath: fallbackChrome } : {}),
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
