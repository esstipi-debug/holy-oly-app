import { defineConfig, devices, chromium } from "@playwright/test";
import { existsSync } from "node:fs";

const defaultChrome = chromium.executablePath();
const fallbackChrome = existsSync(defaultChrome)
  ? undefined
  : ["/opt/ms-playwright/chromium-1255/chrome-linux64/chrome", "/usr/bin/google-chrome"].find((p) => existsSync(p));

// E6 — security E2E against the real app (SPA + API same-origin, real Postgres).
// Serial single-worker: tests share one server + DB and some mutate state (coach B signup).
export default defineConfig({
  testDir: "./e2e",
  testIgnore: ["**/lifecycle.spec.ts"],
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: "http://127.0.0.1:8788",
    trace: "retain-on-failure",
    launchOptions: {
      ...(fallbackChrome ? { executablePath: fallbackChrome } : {}),
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
