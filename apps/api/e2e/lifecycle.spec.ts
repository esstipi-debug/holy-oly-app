/**
 * Virgin-Postgres + SERVE_WEB=true Full-Lifecycle Browser Audit (no seed.ts).
 *
 * Covers both mobile (390x844) and desktop (1440x900):
 *  1) Fresh Coach & Athlete onboarding WITHOUT dismissing OnboardingCard, using geometric
 *     hit-testing (`document.elementsFromPoint`) on CheckIn primary button, BottomNav / ho-nav,
 *     and Roster controls to catch z-index/overlay click interceptions.
 *  2) Full 1-year multi-cycle progression (3 closed cycles + active Cycle 4, expired Cycle 1 comp,
 *     ~300 check-ins + bodyweight, ~140 logged workouts, PR + RM update, menstrual opt-in) verifying
 *     both Athlete and Coach screens in a real Chromium browser with zero console/page/HTTP/overflow
 *     errors and zero contradictory empty states or fabricated physiological metrics.
 */
import { test, expect, type Page, type Locator } from "@playwright/test";
import EmbeddedPostgres from "embedded-postgres";
import type { FastifyInstance } from "fastify";
import { execSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const API_DIR = resolve(HERE, "..");
const WEB_DIST = resolve(API_DIR, "..", "web", "dist");
const PG_PORT = 5437;
const APP_PORT = 8789;
const BASE_URL = `http://127.0.0.1:${APP_PORT}`;
const DATA_DIR = resolve(API_DIR, ".pgdata-e2e-lifecycle");
const DB_URL = `postgresql://holyoly:holyoly@127.0.0.1:${PG_PORT}/holyoly_lifecycle?schema=public`;

// ── Virtual Clock installed BEFORE dynamic importing server/prisma ───────────
const RealDate = Date;
let clockOffsetMs = 0;

function addDaysIso(startIso: string, days: number): string {
  const baseMs = RealDate.parse(`${startIso}T12:00:00Z`);
  return new RealDate(baseMs + days * 86_400_000).toISOString().slice(0, 10);
}

function setVirtualIso(iso: string): void {
  const targetMs = RealDate.parse(`${iso}T12:00:00Z`);
  clockOffsetMs = targetMs - RealDate.now();
}

function resetClockToNow(): void {
  clockOffsetMs = 0;
}

function installVirtualClock(): void {
  function SimDate(this: unknown, ...args: unknown[]): unknown {
    if (!new.target) return new RealDate(RealDate.now() + clockOffsetMs).toString();
    if (args.length === 0) return new RealDate(RealDate.now() + clockOffsetMs);
    return new (RealDate as unknown as { new (...a: unknown[]): Date })(...args);
  }
  SimDate.prototype = RealDate.prototype;
  Object.setPrototypeOf(SimDate, RealDate);
  SimDate.now = () => RealDate.now() + clockOffsetMs;
  SimDate.parse = RealDate.parse.bind(RealDate);
  SimDate.UTC = RealDate.UTC.bind(RealDate);
  globalThis.Date = SimDate as unknown as DateConstructor;
}

class CookieHttp {
  private cookies = new Map<string, string>();
  async req<T = unknown>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    pathUrl: string,
    body?: unknown,
  ): Promise<{ status: number; body: T }> {
    const cookieHeader = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(`${BASE_URL}${pathUrl}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const sc of setCookies) {
      const [nv] = sc.split(";");
      const eq = nv!.indexOf("=");
      if (eq > 0) {
        const k = nv!.slice(0, eq).trim();
        const v = nv!.slice(eq + 1).trim();
        if (!v || /max-age=0\b/i.test(sc)) this.cookies.delete(k);
        else this.cookies.set(k, v);
      }
    }
    const text = await res.text();
    let parsed: unknown = undefined;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = text;
    }
    return { status: res.status, body: parsed as T };
  }
}

async function assertPointerClear(page: Page, locator: Locator, label: string): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  await expect(locator, `${label} should be visible before hit-test`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} boundingBox must exist`).not.toBeNull();
  const cx = box!.x + box!.width / 2;
  const cy = box!.y + box!.height / 2;

  const hit = await locator.evaluate(
    (el, pt) => {
      const stack = document.elementsFromPoint(pt.cx, pt.cy);
      const top = stack[0] ?? null;
      const ok = top !== null && (top === el || el.contains(top) || top.contains(el));
      const describe = (node: Element | null) =>
        node
          ? `${node.tagName.toLowerCase()}${node.className ? "." + String(node.className).trim().replace(/\s+/g, ".") : ""} "${(node.textContent ?? "").trim().slice(0, 60)}"`
          : "null";
      return { ok, topDesc: describe(top), elDesc: describe(el), stackSize: stack.length };
    },
    { cx, cy },
  );

  expect(hit.ok, `Pointer intercepted on "${label}": top element is ${hit.topDesc} over ${hit.elDesc}`).toBe(true);
}

interface Diagnostics {
  consoleErrors: string[];
  pageErrors: string[];
  badResponses: string[];
}

function attachDiagnostics(page: Page, opts?: { allowDay0EmptySeries404?: boolean }): Diagnostics {
  const d: Diagnostics = { consoleErrors: [], pageErrors: [], badResponses: [] };
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    const locUrl = msg.location()?.url ?? "";
    const isExpectedAuth401 = text.includes("status of 401") && locUrl.endsWith("/auth/me");
    const isAllowedDay0Series404 =
      Boolean(opts?.allowDay0EmptySeries404) && text.includes("status of 404") && locUrl.endsWith("/me/series");
    if (isExpectedAuth401 || isAllowedDay0Series404) return;
    d.consoleErrors.push(text);
  });
  page.on("pageerror", (err) => {
    d.pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    const url = res.url();
    const status = res.status();
    if (status === 401 && url.endsWith("/auth/me")) return;
    if (status === 404 && url.includes("/cycle")) return;
    if (opts?.allowDay0EmptySeries404 && status === 404 && url.endsWith("/me/series")) return;
    if (status >= 400) {
      d.badResponses.push(`${status} ${res.request().method()} ${url}`);
    }
  });
  return d;
}

async function assertNoOverflow(page: Page, label: string): Promise<void> {
  const res = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));
  expect(res.scrollW, `${label}: horizontal overflow scrollWidth=${res.scrollW} > clientWidth=${res.clientW}`).toBeLessThanOrEqual(
    res.clientW + 1,
  );
}

async function loginUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: /^(Sign in|Ingresar)$/i }).click();
}

let pg: EmbeddedPostgres;
let app: FastifyInstance;
let prismaMod: typeof import("../src/db/client");

test.describe("Virgin-Postgres SERVE_WEB=true Lifecycle Browser Suite", () => {
  test.beforeAll(async () => {
    if (!existsSync(WEB_DIST)) {
      throw new Error(`Missing ${WEB_DIST}. Build with: VITE_API_ENABLED=true pnpm --filter @holy-oly/web build`);
    }
    installVirtualClock();
    resetClockToNow();

    rmSync(DATA_DIR, { recursive: true, force: true });
    pg = new EmbeddedPostgres({
      databaseDir: DATA_DIR,
      user: "holyoly",
      password: "holyoly",
      port: PG_PORT,
      persistent: false,
      initdbFlags: ["--encoding=UTF8", "--locale=C"],
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase("holyoly_lifecycle");

    const env = { ...process.env, DATABASE_URL: DB_URL };
    execSync("pnpm exec prisma migrate deploy", { cwd: API_DIR, env, stdio: "inherit" });

    process.env.DATABASE_URL = DB_URL;
    process.env.SERVE_WEB = "true";
    process.env.WEB_DIST_PATH = WEB_DIST;
    delete process.env.NODE_ENV;

    prismaMod = await import("../src/db/client");
    expect(await prismaMod.prisma.user.count()).toBe(0);
    expect(await prismaMod.prisma.athlete.count()).toBe(0);

    const { buildServer } = await import("../src/server");
    app = buildServer({ rateLimit: false });
    await app.listen({ port: APP_PORT, host: "127.0.0.1" });
  });

  test.afterAll(async () => {
    resetClockToNow();
    globalThis.Date = RealDate;
    await app?.close().catch(() => undefined);
    await prismaMod?.prisma.$disconnect().catch(() => undefined);
    await pg?.stop().catch(() => undefined);
    rmSync(DATA_DIR, { recursive: true, force: true });
  });

  test("1) Day-0 Coach & Athlete onboarding WITHOUT dismissing OnboardingCard (hit-testing on 390x844 & 1440x900)", async ({
    browser,
  }) => {
    resetClockToNow();
    const todayIso = new RealDate().toISOString().slice(0, 10);

    // Seed virgin flow purely via public signup + vinculo + coach plan APIs (no seed.ts)
    const coachApi = new CookieHttp();
    const athApi = new CookieHttp();

    expect(
      (
        await coachApi.req("POST", "/auth/signup", {
          email: "onb-coach@holyoly.test",
          password: "Onb-Coach-Password-1",
          role: "coach",
          name: "Coach Onboard",
          acceptTerms: true,
        })
      ).status,
    ).toBe(201);
    const cMe = await coachApi.req<{ id: string }>("GET", "/auth/me");
    await prismaMod.prisma.user.update({ where: { id: cMe.body.id }, data: { emailVerified: true } });
    expect((await coachApi.req("POST", "/billing/mock/activate")).status).toBe(200);

    expect(
      (
        await athApi.req("POST", "/auth/signup", {
          email: "onb-athlete@holyoly.test",
          password: "Onb-Athlete-Password-1",
          role: "atleta",
          name: "Valeria Onb",
          sexo: "F",
          weightKg: 59,
          acceptTerms: true,
        })
      ).status,
    ).toBe(201);
    const aMe = await athApi.req<{ athleteId: string }>("GET", "/auth/me");

    const inv = await coachApi.req<{ inviteCode: string }>("POST", "/invite/rotate");
    const acc = await athApi.req<{ id: string }>("POST", "/vinculos/accept", { code: inv.body.inviteCode });
    expect((await coachApi.req("POST", `/vinculos/${acc.body.id}/confirm`)).status).toBe(200);
    expect(
      (
        await coachApi.req("PUT", `/athletes/${aMe.body.athleteId}/plan`, {
          atletaId: aMe.body.athleteId,
          macroId: "coreano-5d",
          startWeek: 1,
          startDate: todayIso,
          rms: { arranque: 68, envion: 86, sentadilla: 112, frente: 96 },
          comps: [],
        })
      ).status,
    ).toBe(200);

    for (const vp of [
      { width: 390, height: 844, name: "390x844" },
      { width: 1440, height: 900, name: "1440x900" },
    ]) {
      // A) Athlete WITHOUT dismissing OnboardingCard
      const athCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const athPage = await athCtx.newPage();
      const athDiag = attachDiagnostics(athPage, { allowDay0EmptySeries404: true });

      await loginUi(athPage, "onb-athlete@holyoly.test", "Onb-Athlete-Password-1");
      await expect(athPage.getByText(/Hi, Valeria/i)).toBeVisible({ timeout: 15_000 });
      await expect(athPage.getByTestId("onboarding-card")).toBeVisible();
      await assertNoOverflow(athPage, `athlete-home-${vp.name}`);

      // Verify bottom nav links are NOT occluded by OnboardingCard
      const navLinks = athPage.locator("nav.ho-nav a.ho-nav__btn");
      expect(await navLinks.count()).toBe(3);
      for (let i = 0; i < 3; i++) {
        await assertPointerClear(athPage, navLinks.nth(i), `athlete-${vp.name}-nav-${i}`);
      }

      // Verify primary check-in CTA is NOT occluded and open CheckIn WITHOUT dismissing OnboardingCard!
      const cta = athPage.locator("button.ho-cta, button.ho-cta__done");
      await assertPointerClear(athPage, cta, `athlete-${vp.name}-checkin-cta`);
      await cta.click();

      // Advance through all 6 face steps cleanly (tap auto-advances 300ms) -> reach weight step
      const dialog = athPage.getByRole("dialog");
      await expect(dialog).toBeVisible();
      for (let s = 0; s < 6; s++) {
        const face = dialog.locator("button.ho-face").nth(3);
        await assertPointerClear(athPage, face, `athlete-${vp.name}-checkin-face-step${s}`);
        await face.click();
        await athPage.waitForTimeout(360);
      }

      // Critical BOT-01 geometric check: "Save check-in" button MUST have clear pointer path even when OnboardingCard was never dismissed!
      const saveBtn = dialog.getByRole("button", { name: /^(Save check-in|Guardar check-in)$/i });
      await assertPointerClear(athPage, saveBtn, `athlete-${vp.name}-checkin-save`);
      await saveBtn.click(); // NO { force: true }!
      await expect(dialog.getByText(/^(Done!|¡Listo!)$/i)).toBeVisible({ timeout: 10_000 });
      await dialog.getByRole("button", { name: /^(Back to home|Volver al inicio)$/i }).click();

      expect(athDiag.consoleErrors, `consoleErrors athlete-${vp.name}`).toEqual([]);
      expect(athDiag.pageErrors, `pageErrors athlete-${vp.name}`).toEqual([]);
      expect(athDiag.badResponses, `badResponses athlete-${vp.name}`).toEqual([]);
      await athCtx.close();

      // B) Coach WITHOUT dismissing OnboardingCard
      const coachCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const coachPage = await coachCtx.newPage();
      const coachDiag = attachDiagnostics(coachPage);

      await loginUi(coachPage, "onb-coach@holyoly.test", "Onb-Coach-Password-1");
      await expect(coachPage.getByText("Valeria Onb")).toBeVisible({ timeout: 15_000 });
      await expect(coachPage.getByTestId("onboarding-card")).toBeVisible();
      await assertNoOverflow(coachPage, `coach-roster-${vp.name}`);

      const coachNavLinks = coachPage.locator('nav[aria-label] a');
      expect(await coachNavLinks.count()).toBe(3);
      for (let i = 0; i < 3; i++) {
        await assertPointerClear(coachPage, coachNavLinks.nth(i), `coach-${vp.name}-bottom-nav-${i}`);
      }

      const athleteCard = coachPage.getByText("Valeria Onb").first();
      await assertPointerClear(coachPage, athleteCard, `coach-${vp.name}-athlete-card`);
      expect(coachDiag.consoleErrors, `consoleErrors coach-${vp.name}`).toEqual([]);
      expect(coachDiag.pageErrors, `pageErrors coach-${vp.name}`).toEqual([]);
      await coachCtx.close();
    }
  });

  test("2) Full 1-year multi-cycle progression -> browser UI truth across Athlete & Coach (390x844 & 1440x900)", async ({
    browser,
  }) => {
    const realTodayIso = new RealDate().toISOString().slice(0, 10);
    const startYearIso = addDaysIso(realTodayIso, -364);
    setVirtualIso(startYearIso);

    const coachApi = new CookieHttp();
    const athApi = new CookieHttp();

    expect(
      (
        await coachApi.req("POST", "/auth/signup", {
          email: "yr-coach@holyoly.test",
          password: "Year-Coach-Password-1",
          role: "coach",
          name: "Coach FullYear",
          acceptTerms: true,
        })
      ).status,
    ).toBe(201);
    const cMe = await coachApi.req<{ id: string; coachId: string }>("GET", "/auth/me");
    await prismaMod.prisma.user.update({ where: { id: cMe.body.id }, data: { emailVerified: true } });
    // Keep subscription valid across the entire 365-day simulation window + today
    await prismaMod.prisma.subscription.update({
      where: { coachId: cMe.body.coachId },
      data: { status: "active", currentPeriodEnd: new RealDate(RealDate.now() + 800 * 86_400_000) },
    });

    expect(
      (
        await athApi.req("POST", "/auth/signup", {
          email: "yr-athlete@holyoly.test",
          password: "Year-Athlete-Password-1",
          role: "atleta",
          name: "Camila Year",
          sexo: "F",
          weightKg: 64,
          acceptTerms: true,
        })
      ).status,
    ).toBe(201);
    const aMe = await athApi.req<{ athleteId: string }>("GET", "/auth/me");
    const athleteId = aMe.body.athleteId;

    const inv = await coachApi.req<{ inviteCode: string }>("POST", "/invite/rotate");
    const acc = await athApi.req<{ id: string }>("POST", "/vinculos/accept", { code: inv.body.inviteCode });
    expect((await coachApi.req("POST", `/vinculos/${acc.body.id}/confirm`)).status).toBe(200);

    // Activate female cycle (context redacted to coach)
    expect(
      (
        await athApi.req("PUT", "/me/cycle", {
          share: "full",
          state: "regular",
          lastPeriodStart: addDaysIso(realTodayIso, -12),
          cycleLengthDays: 28,
          consent: true,
        })
      ).status,
    ).toBe(200);

    // 4 cycles spanning 364 days -> today is Cycle 4 week 3!
    const cycles = [
      { offset: 0, macroId: "coreano-5d", weeks: 12, expiredComp: { name: "Cycle1-Expired-Cup", dateOffset: 60 }, rms: { arranque: 70, envion: 90, sentadilla: 115, frente: 100 } },
      { offset: 84, macroId: "ruso-5d", weeks: 16, rms: { arranque: 74, envion: 95, sentadilla: 122, frente: 106 } },
      { offset: 196, macroId: "coreano-5d", weeks: 12, rms: { arranque: 78, envion: 99, sentadilla: 128, frente: 110 } },
      { offset: 350, macroId: "coreano-5d", weeks: 12, currentComp: { name: "Cycle4-Nationals", dateOffset: 420 }, rms: { arranque: 82, envion: 104, sentadilla: 134, frente: 116 } },
    ];

    // Step across 365 days ensuring sliding session renewal never lapses during simulation
    let cycleIdx = 0;
    for (let day = 0; day <= 364; day++) {
      const iso = addDaysIso(startYearIso, day);
      setVirtualIso(iso);

      // Keep cookies fresh across simulated months
      if (day % 20 === 0) {
        await coachApi.req("GET", "/auth/me");
        await athApi.req("GET", "/auth/me");
      }

      const c = cycles[cycleIdx];
      if (c && day === c.offset) {
        if (c.expiredComp) {
          await coachApi.req("PUT", `/athletes/${athleteId}/comps`, [
            { name: c.expiredComp.name, week: 9, date: addDaysIso(startYearIso, c.expiredComp.dateOffset) },
          ]);
        }
        if (c.currentComp) {
          await coachApi.req("PUT", `/athletes/${athleteId}/comps`, [
            { name: "Cycle1-Expired-Cup", week: 9, date: addDaysIso(startYearIso, 60) },
            { name: c.currentComp.name, week: 10, date: addDaysIso(startYearIso, c.currentComp.dateOffset) },
          ]);
        }
        expect(
          (
            await coachApi.req("PUT", `/athletes/${athleteId}/plan`, {
              atletaId: athleteId,
              macroId: c.macroId,
              startWeek: 1,
              startDate: iso,
              rms: c.rms,
              comps: [],
            })
          ).status,
        ).toBe(200);
        cycleIdx++;
      }

      // Daily check-in ~85% of days (including weight)
      if (day % 7 !== 6) {
        await athApi.req("PUT", "/me/daylog", {
          fatiga: 2 + (day % 2),
          dolor: 1 + (day % 2),
          estres: 2,
          humor: 4 + (day % 2),
          motivacion: 4 + (day % 2),
          sueno: 4,
          weight: Number((64 + Math.sin(day / 20) * 0.6).toFixed(1)),
        });
      }

      // Log 3 workouts per week across Cycles 1-3 and Cycle 4 Week 1-2 (leaving Cycle 4 Week 3 clean pending for today!)
      const activeCycle = cycles[cycleIdx - 1]!;
      const daysIntoCycle = day - activeCycle.offset;
      const weekInCycle = Math.floor(daysIntoCycle / 7) + 1;
      const dowInCycle = daysIntoCycle % 7;
      const isFinalCurrentWeek = cycleIdx === cycles.length && day === 364;
      if (!isFinalCurrentWeek && (dowInCycle === 0 || dowInCycle === 2 || dowInCycle === 4)) {
        const sessIdx = dowInCycle === 0 ? 0 : dowInCycle === 2 ? 1 : 2;
        const sesRes = await athApi.req<Array<{ sessionIdx: number; exercises: Array<{ movementId: string; targetKg?: number }> }>>(
          "GET",
          `/me/sessions?week=${weekInCycle}`,
        );
        const s = sesRes.body.find((x) => x.sessionIdx === sessIdx);
        if (s && s.exercises.length > 0) {
          const ex = s.exercises[0]!;
          const kg = Math.max(25, ex.targetKg ?? 60);
          await athApi.req("PUT", `/me/session/${weekInCycle}/${sessIdx}`, {
            fecha: iso,
            actuals: [{ order: 0, movementId: ex.movementId, done: true, kg, reps: 2, sets: [{ kg, reps: 2, done: true }] }],
          });
        }
      }
    }

    // Back to real present day!
    resetClockToNow();

    for (const vp of [
      { width: 390, height: 844, name: "390x844" },
      { width: 1440, height: 900, name: "1440x900" },
    ]) {
      // A) Athlete Browser Audit after 1 full year
      const athCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const athPage = await athCtx.newPage();
      const athDiag = attachDiagnostics(athPage);

      await loginUi(athPage, "yr-athlete@holyoly.test", "Year-Athlete-Password-1");
      await expect(athPage.getByText(/Hi, Camila/i)).toBeVisible({ timeout: 15_000 });
      await expect(athPage.getByText(/No data yet/i)).toHaveCount(0);
      await expect(athPage.getByText(/Cycle1-Expired-Cup/)).toHaveCount(0);
      await expect(athPage.getByText("Cycle4-Nationals")).toBeVisible();
      await assertNoOverflow(athPage, `yr-athlete-home-${vp.name}`);

      // Navigate via bottom nav to My progress
      await athPage.locator("nav.ho-nav a.ho-nav__btn").nth(1).click();
      await expect(athPage.getByRole("main").getByText("My progress")).toBeVisible({ timeout: 10_000 });
      await expect(athPage.getByText(/No data yet/i)).toHaveCount(0);
      // Must NOT fabricate wearable HRV/RHR recovery card!
      await expect(athPage.getByRole("tab", { name: "recuperacion" })).toHaveCount(0);
      await expect(athPage.getByText("Your recovery", { exact: true })).toHaveCount(0);
      // Must render Load, Wellness, and Weight carousel slides with zero fake metrics
      await athPage.getByRole("tab", { name: "carga" }).click();
      await expect(athPage.getByText("Your load", { exact: true })).toBeVisible();
      await athPage.getByRole("tab", { name: "bienestar" }).click();
      await expect(athPage.getByText("Your wellness", { exact: true })).toBeVisible();
      await athPage.getByRole("tab", { name: "peso" }).click();
      await expect(athPage.getByText("Your weight", { exact: true })).toBeVisible();
      // Must show archived cycles from 1 year of training (Cycles 1..3 = 3 closed cycles)!
      await expect(athPage.getByText("Your cycles", { exact: true })).toBeVisible();
      await expect(athPage.getByText(/3 cycles/i)).toBeVisible();
      await assertNoOverflow(athPage, `yr-athlete-progreso-${vp.name}`);

      // Check workout screen has no stale Cycle 1 completion in Cycle 4 week 3 Day 1
      await athPage.locator("nav.ho-nav a.ho-nav__btn").nth(0).click();
      await expect(athPage.getByText(/Hi, Camila/i)).toBeVisible();
      const logWorkoutBtn = athPage.getByRole("button", { name: /Log workout/i });
      await expect(logWorkoutBtn).toBeVisible();
      await logWorkoutBtn.click();
      await expect(athPage.getByRole("button", { name: /Start workout/i })).toBeVisible({ timeout: 10_000 });
      await assertNoOverflow(athPage, `yr-athlete-entreno-${vp.name}`);

      expect(athDiag.consoleErrors, `consoleErrors yr-athlete-${vp.name}`).toEqual([]);
      expect(athDiag.pageErrors, `pageErrors yr-athlete-${vp.name}`).toEqual([]);
      expect(athDiag.badResponses, `badResponses yr-athlete-${vp.name}`).toEqual([]);
      await athCtx.close();

      // B) Coach Browser Audit after 1 full year
      const coachCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const coachPage = await coachCtx.newPage();
      const coachDiag = attachDiagnostics(coachPage);

      await loginUi(coachPage, "yr-coach@holyoly.test", "Year-Coach-Password-1");
      await expect(coachPage.getByText("Camila Year").first()).toBeVisible({ timeout: 15_000 });
      await coachPage.getByTestId("onboarding-card").getByRole("button").click(); // Dismiss coach onboarding once to inspect full drilldown cleanly
      await coachPage.getByText("Camila Year").first().click();

      await expect(coachPage.getByText("Target competition")).toBeVisible({ timeout: 10_000 });
      await expect(coachPage.getByText(/Cycle1-Expired-Cup/)).toHaveCount(0);
      await expect(coachPage.getByText(/Cycle4-Nationals/).first()).toBeVisible();
      await assertNoOverflow(coachPage, `yr-coach-plan-${vp.name}`);

      // Switch to Monitor tab -> MUST be visible & show ACWR + Load + Weight charts with ZERO NaN SVG coords!
      const monitorTabBtn = coachPage.getByRole("button", { name: /^(Monitor)$/i });
      await expect(monitorTabBtn).toBeVisible();
      await monitorTabBtn.click();
      await expect(coachPage.getByText("ACWR", { exact: true })).toBeVisible();
      await expect(coachPage.getByText("Acute vs chronic load", { exact: true })).toBeVisible();
      await expect(coachPage.getByText("Weight vs category", { exact: true })).toBeVisible();
      await assertNoOverflow(coachPage, `yr-coach-monitor-${vp.name}`);

      const nanSvgAttrs = await coachPage.evaluate(() => {
        const bad: string[] = [];
        document.querySelectorAll("svg path, svg circle, svg rect, svg line").forEach((el) => {
          for (const attr of ["d", "cx", "cy", "x", "y", "width", "height", "x1", "y1", "x2", "y2"]) {
            const val = el.getAttribute(attr);
            if (val && /NaN|Infinity/i.test(val)) bad.push(`${el.tagName}[${attr}="${val}"]`);
          }
        });
        return bad;
      });
      expect(nanSvgAttrs, `Monitor SVG has NaN/Infinity coordinates`).toEqual([]);

      expect(coachDiag.consoleErrors, `consoleErrors yr-coach-${vp.name}`).toEqual([]);
      expect(coachDiag.pageErrors, `pageErrors yr-coach-${vp.name}`).toEqual([]);
      expect(coachDiag.badResponses, `badResponses yr-coach-${vp.name}`).toEqual([]);
      await coachCtx.close();
    }
  });
});
