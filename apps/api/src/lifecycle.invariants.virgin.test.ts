/**
 * Virgin-Postgres Full-Lifecycle & Invariant Suite (no seed.ts).
 *
 * Part 1: Static Read/Write Prisma Matrix across apps/api/src (excluding seed*.ts & test files)
 *         detecting read-only ghost tables without a runtime writer.
 * Part 2: Deterministic seeded (SEED=20261207) stateful invariant runner spanning a full leap year
 *         (2027-12-07 -> 2028-12-07, including 2028-02-29), >= 100 randomized transitions +
 *         edge cases (multi-cycle transitions, partial/complete/zero re-assignments, expired/moved
 *         competitions, PRs, anular/desanular, female/male cycle privacy, billing expiry, and
 *         concurrent Promise.all double-submits).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import path from "node:path";
import {
  MACROCYCLES,
  MonitorSeriesSchema,
  MacroHistoryViewSchema,
  MePlanViewSchema,
  type MePlanView,
  type MonitorSeries,
  type MacroHistoryView,
  type SessionView,
  type MeRecorrido,
  type MeHeatDays,
  type PrCandidate,
} from "@holy-oly/core";
import { prisma } from "./db/client";
import { buildServer } from "./server";

const SEED = 20261207;
const START_ISO = "2027-12-07"; // Covers leap day 2028-02-29 across a 365-day year!

// ── Virtual Clock (installed cleanly and restored in afterAll) ─────────────────
const RealDate = Date;
let clockOffsetMs = 0;
let currentVirtualIso = START_ISO;

function addDaysIso(startIso: string, days: number): string {
  const baseMs = RealDate.parse(`${startIso}T12:00:00Z`);
  return new RealDate(baseMs + days * 86_400_000).toISOString().slice(0, 10);
}

function setVirtualIso(iso: string): string {
  currentVirtualIso = iso;
  const targetMs = RealDate.parse(`${iso}T12:00:00Z`);
  clockOffsetMs = targetMs - RealDate.now();
  return iso;
}

function installVirtualClock(): () => void {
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
  return () => {
    clockOffsetMs = 0;
    globalThis.Date = RealDate;
  };
}

// ── Deterministic PRNG (Mulberry32) ────────────────────────────────────────────
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Cookie-aware HTTP inject client ────────────────────────────────────────────
class AgentClient {
  private cookies = new Map<string, string>();
  constructor(private readonly app: FastifyInstance) {}

  async req<T = unknown>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    payload?: unknown,
  ): Promise<{ status: number; body: T; raw: string }> {
    const cookieHeader = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await this.app.inject({
      method,
      url,
      headers: cookieHeader ? { cookie: cookieHeader } : undefined,
      payload: payload as Record<string, unknown> | undefined,
    });
    for (const c of res.cookies) {
      if (!c.value || c.maxAge === 0) this.cookies.delete(c.name);
      else this.cookies.set(c.name, c.value);
    }
    let body: unknown = undefined;
    try {
      body = res.body ? JSON.parse(res.body) : undefined;
    } catch {
      body = res.body;
    }
    return { status: res.statusCode, body: body as T, raw: res.body };
  }
}

// ── Deep HR-1 / Privacy Forbidden-Key Scanner ──────────────────────────────────
function findForbiddenKeys(obj: unknown, forbidden: Set<string>, trail = "$"): string[] {
  if (obj == null || typeof obj !== "object") return [];
  if (Array.isArray(obj)) {
    return obj.flatMap((item, i) => findForbiddenKeys(item, forbidden, `${trail}[${i}]`));
  }
  const hits: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (forbidden.has(k.toLowerCase()) && v !== undefined) {
      hits.push(`${trail}.${k}`);
    }
    hits.push(...findForbiddenKeys(v, forbidden, `${trail}.${k}`));
  }
  return hits;
}

function collectNonFiniteNumbers(obj: unknown, trail = "$"): string[] {
  if (typeof obj === "number") return Number.isFinite(obj) ? [] : [trail];
  if (obj == null || typeof obj !== "object") return [];
  if (Array.isArray(obj)) {
    return obj.flatMap((item, i) => collectNonFiniteNumbers(item, `${trail}[${i}]`));
  }
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    collectNonFiniteNumbers(v, `${trail}.${k}`),
  );
}

// ── Static Read/Write Prisma Matrix Helper ─────────────────────────────────────
function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...walkTsFiles(full));
    } else if (
      ent.name.endsWith(".ts") &&
      !ent.name.endsWith(".test.ts") &&
      !ent.name.endsWith(".spec.ts") &&
      !/^seed/i.test(ent.name)
    ) {
      out.push(full);
    }
  }
  return out;
}

interface ShadowState {
  athleteId: string;
  nombre: string;
  hasPlan: boolean;
  planStartDate?: string;
  currentMacroId?: string;
  activeSessionsDone: number;
  expectedArchivedCycles: number;
  everLoggedDayOrSession: boolean;
  expiredCompNames: Set<string>;
}

describe("Virgin Postgres lifecycle invariants (no seed.ts)", () => {
  let app: FastifyInstance;
  let restoreClock: () => void;

  beforeAll(async () => {
    // Must start on a 100% virgin DB (migrations deployed, ZERO seed.ts).
    const users = await prisma.user.count();
    const athletes = await prisma.athlete.count();
    expect(users).toBe(0);
    expect(athletes).toBe(0);

    restoreClock = installVirtualClock();
    setVirtualIso(START_ISO);
    app = buildServer({ rateLimit: false });
    await app.ready();
  });

  afterAll(async () => {
    restoreClock?.();
    await app?.close();
    await prisma.$disconnect();
  });

  it("Part 1: Static Prisma Read/Write matrix detects read-only ghost tables without runtime writers", () => {
    const schemaPath = path.resolve(import.meta.dirname, "../prisma/schema.prisma");
    const srcRoot = path.resolve(import.meta.dirname);
    const schemaText = fs.readFileSync(schemaPath, "utf8");
    const models = [...schemaText.matchAll(/^model\s+([A-Za-z0-9_]+)\s+\{/gm)].map((m) => m[1]!);
    expect(models.length).toBeGreaterThanOrEqual(20);

    const files = walkTsFiles(srcRoot);
    const readOps = ["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"];
    const writeOps = ["create", "createMany", "createManyAndReturn", "update", "updateMany", "upsert", "delete", "deleteMany"];

    const matrix: Array<{ model: string; reads: number; writes: number }> = [];
    for (const model of models) {
      const delegate = model[0]!.toLowerCase() + model.slice(1);
      const readRe = new RegExp(`\\.${delegate}\\.(?:${readOps.join("|")})\\b`, "g");
      const writeRe = new RegExp(`\\.${delegate}\\.(?:${writeOps.join("|")})\\b`, "g");
      let reads = 0;
      let writes = 0;
      for (const f of files) {
        const content = fs.readFileSync(f, "utf8");
        reads += content.match(readRe)?.length ?? 0;
        writes += content.match(writeRe)?.length ?? 0;
      }
      matrix.push({ model, reads, writes });
    }

    const readOnlyGhosts = matrix.filter((r) => r.reads > 0 && r.writes === 0).map((r) => r.model);
    // MonitorWeek is an optional external-telemetry table with runtime derivation fallback in getSeries.
    // Every other read model MUST have at least one runtime writer (MacroHistory must NOT be a seed ghost).
    const ALLOWLIST = new Set(["MonitorWeek"]);
    const unexpectedGhosts = readOnlyGhosts.filter((m) => !ALLOWLIST.has(m));
    expect(
      unexpectedGhosts,
      `Read-only Prisma ghost models without runtime writer: ${JSON.stringify(unexpectedGhosts)} (full ghosts: ${JSON.stringify(readOnlyGhosts)})`,
    ).toEqual([]);
  });

  it("Part 2: Seeded stateful invariants across 1 leap year (2027-12-07..2028-12-07) & >=100 random/edge steps", async () => {
    const rng = mulberry32(SEED);
    const coach = new AgentClient(app);
    const female = new AgentClient(app);
    const male = new AgentClient(app);
    const selfAthlete = new AgentClient(app);

    // 1. Fresh signups on virgin DB
    expect(
      (
        await coach.req("POST", "/auth/signup", {
          email: "coach-inv@holyoly.test",
          password: "Coach-Strong-Pass-1",
          role: "coach",
          name: "Coach Invariant",
          acceptTerms: true,
        })
      ).status,
    ).toBe(201);
    const coachMe = await coach.req<{ coachId: string; id: string }>("GET", "/auth/me");
    expect(coachMe.status).toBe(200);
    await prisma.user.update({ where: { id: coachMe.body.id }, data: { emailVerified: true } });

    expect(
      (
        await female.req("POST", "/auth/signup", {
          email: "female-inv@holyoly.test",
          password: "Athlete-Strong-Pass-1",
          role: "atleta",
          name: "Lucia F.",
          sexo: "F",
          weightKg: 64,
          acceptTerms: true,
        })
      ).status,
    ).toBe(201);
    const femaleMe = await female.req<{ athleteId: string }>("GET", "/auth/me");

    expect(
      (
        await male.req("POST", "/auth/signup", {
          email: "male-inv@holyoly.test",
          password: "Athlete-Strong-Pass-2",
          role: "atleta",
          name: "Mateo M.",
          sexo: "M",
          weightKg: 81,
          acceptTerms: true,
        })
      ).status,
    ).toBe(201);
    const maleMe = await male.req<{ athleteId: string }>("GET", "/auth/me");

    expect(
      (
        await selfAthlete.req("POST", "/auth/signup", {
          email: "self-inv@holyoly.test",
          password: "Self-Strong-Pass-3",
          role: "atleta",
          name: "Sofia Self",
          sexo: "F",
          weightKg: 59,
          acceptTerms: true,
        })
      ).status,
    ).toBe(201);
    const selfMe = await selfAthlete.req<{ athleteId: string }>("GET", "/auth/me");

    // Link Coach <-> Female & Male
    const inv = await coach.req<{ inviteCode: string }>("POST", "/invite/rotate");
    expect(inv.status).toBe(200);
    for (const cli of [female, male]) {
      const acc = await cli.req<{ id: string }>("POST", "/vinculos/accept", { code: inv.body.inviteCode });
      expect(acc.status).toBe(201);
      const conf = await coach.req("POST", `/vinculos/${acc.body.id}/confirm`);
      expect(conf.status).toBe(200);
    }

    const allClients = [coach, female, male, selfAthlete];
    async function advanceClock(targetIso: string): Promise<string> {
      while (currentVirtualIso < targetIso) {
        const nextHop = addDaysIso(currentVirtualIso, 15);
        const hopIso = nextHop < targetIso ? nextHop : targetIso;
        setVirtualIso(hopIso);
        for (const c of allClients) {
          expect((await c.req("GET", "/auth/me")).status).toBe(200);
        }
      }
      return setVirtualIso(targetIso);
    }

    const shadows = new Map<string, ShadowState>([
      [
        femaleMe.body.athleteId,
        {
          athleteId: femaleMe.body.athleteId,
          nombre: "Lucia F.",
          hasPlan: false,
          activeSessionsDone: 0,
          expectedArchivedCycles: 0,
          everLoggedDayOrSession: false,
          expiredCompNames: new Set(),
        },
      ],
      [
        maleMe.body.athleteId,
        {
          athleteId: maleMe.body.athleteId,
          nombre: "Mateo M.",
          hasPlan: false,
          activeSessionsDone: 0,
          expectedArchivedCycles: 0,
          everLoggedDayOrSession: false,
          expiredCompNames: new Set(),
        },
      ],
      [
        selfMe.body.athleteId,
        {
          athleteId: selfMe.body.athleteId,
          nombre: "Sofia Self",
          hasPlan: false,
          activeSessionsDone: 0,
          expectedArchivedCycles: 0,
          everLoggedDayOrSession: false,
          expiredCompNames: new Set(),
        },
      ],
    ]);

    const clientsByAthleteId = new Map<string, AgentClient>([
      [femaleMe.body.athleteId, female],
      [maleMe.body.athleteId, male],
      [selfMe.body.athleteId, selfAthlete],
    ]);

    const HR1_FORBIDDEN = new Set(["rpe", "acwr"]);
    const CYCLE_FORBIDDEN = new Set(["state", "lastperiodstart", "cyclelengthdays"]);

    async function assertInvariants(stepLabel: string, justAssignedId?: string): Promise<void> {
      const targets = [
        { id: femaleMe.body.athleteId, linked: true },
        { id: maleMe.body.athleteId, linked: true },
        { id: selfMe.body.athleteId, linked: false },
      ];
      for (const t of targets) {
        const cli = clientsByAthleteId.get(t.id)!;
        const sh = shadows.get(t.id)!;

        // 1 & 4. MePlan invariants + CaminoCard bounds + HR-1
        const planRes = await cli.req<MePlanView>("GET", "/me/plan");
        expect(planRes.status, `[${stepLabel}] GET /me/plan status`).toBe(200);
        expect(MePlanViewSchema.safeParse(planRes.body).success, `[${stepLabel}] MePlanViewSchema`).toBe(true);
        expect(findForbiddenKeys(planRes.body, HR1_FORBIDDEN), `[${stepLabel}] /me/plan HR-1`).toEqual([]);

        if (sh.hasPlan) {
          expect(planRes.body.plan, `[${stepLabel}] plan should be non-null`).not.toBeNull();
          const p = planRes.body.plan!;
          expect(p.currentWeek, `[${stepLabel}] currentWeek >= 1`).toBeGreaterThanOrEqual(1);
          expect(p.currentWeek, `[${stepLabel}] currentWeek <= totalWeeks`).toBeLessThanOrEqual(p.totalWeeks);
          for (const c of p.comps) {
            expect(c.week, `[${stepLabel}] comp ${c.name} week >= 1`).toBeGreaterThanOrEqual(1);
            expect(c.week, `[${stepLabel}] comp ${c.name} week <= totalWeeks (${p.totalWeeks})`).toBeLessThanOrEqual(p.totalWeeks);
            expect(
              sh.expiredCompNames.has(c.name),
              `[${stepLabel}] expired comp "${c.name}" leaked into active CaminoCard`,
            ).toBe(false);
          }
        } else {
          expect(planRes.body.plan, `[${stepLabel}] unassigned athlete must have plan=null`).toBeNull();
        }

        // 2. MacroHistory invariants (schema + monotonic ordinals + exact archived count)
        const mhRes = await cli.req<MacroHistoryView>("GET", "/me/macro-history");
        expect(mhRes.status, `[${stepLabel}] GET /me/macro-history`).toBe(200);
        expect(MacroHistoryViewSchema.safeParse(mhRes.body).success).toBe(true);
        expect(findForbiddenKeys(mhRes.body, HR1_FORBIDDEN)).toEqual([]);
        expect(mhRes.body.cyclesDone, `[${stepLabel}] cyclesDone for ${sh.nombre}`).toBe(sh.expectedArchivedCycles);
        const ordinals = mhRes.body.entries.map((e) => e.ordinal);
        expect(new Set(ordinals).size, `[${stepLabel}] unique MacroHistory ordinals`).toBe(ordinals.length);
        for (const e of mhRes.body.entries) {
          expect(e.sessionsDone).toBeGreaterThan(0);
          expect(e.startDate <= e.endDate, `[${stepLabel}] MacroHistory startDate <= endDate`).toBe(true);
        }
        if (t.linked) {
          const coachMh = await coach.req<MacroHistoryView>("GET", `/athletes/${t.id}/macro-history`);
          expect(coachMh.status).toBe(200);
          expect(coachMh.body.cyclesDone).toBe(mhRes.body.cyclesDone);
        }

        // 3. Honest derived Series invariants
        const serRes = await cli.req<MonitorSeries>("GET", "/me/series");
        if (!sh.everLoggedDayOrSession) {
          expect(serRes.status, `[${stepLabel}] empty athlete GET /me/series must be 404`).toBe(404);
        } else {
          expect(serRes.status, `[${stepLabel}] athlete with real logs GET /me/series must be 200`).toBe(200);
          expect(MonitorSeriesSchema.safeParse(serRes.body).success, `[${stepLabel}] MonitorSeriesSchema`).toBe(true);
          expect(collectNonFiniteNumbers(serRes.body), `[${stepLabel}] no NaN/Inf in series`).toEqual([]);
          // NEVER fabricate wearable HRV or RHR!
          expect(serRes.body.hrv, `[${stepLabel}] must not fabricate HRV`).toEqual([]);
          expect(serRes.body.hrvBase, `[${stepLabel}] hrvBase must be 0`).toBe(0);
          expect(serRes.body.rhr, `[${stepLabel}] must not fabricate RHR`).toEqual([]);
          expect(serRes.body.rhrBase, `[${stepLabel}] rhrBase must be 0`).toBe(0);
          expect(findForbiddenKeys(serRes.body, HR1_FORBIDDEN), `[${stepLabel}] /me/series HR-1`).toEqual([]);
          if (t.linked) {
            const coachSer = await coach.req<MonitorSeries>("GET", `/athletes/${t.id}/series`);
            expect(coachSer.status).toBe(200);
            expect(collectNonFiniteNumbers(coachSer.body)).toEqual([]);
          }
        }

        // 5. Isolation on justAssigned cycle + HR-1 on recorrido/heatdays/sessions
        if (justAssignedId === t.id && sh.hasPlan) {
          const w1 = await cli.req<SessionView[]>("GET", "/me/sessions?week=1");
          expect(w1.status).toBe(200);
          expect(findForbiddenKeys(w1.body, HR1_FORBIDDEN)).toEqual([]);
          for (const s of w1.body) {
            expect(s.fecha, `[${stepLabel}] new cycle w1 must have no stale fecha`).toBeUndefined();
            expect(s.anulado, `[${stepLabel}] new cycle w1 must not be anulado`).toBeUndefined();
            for (const ex of s.exercises) {
              expect(ex.actual, `[${stepLabel}] new cycle w1 must have no stale actual`).toBeUndefined();
            }
          }
          const rec = await cli.req<MeRecorrido>("GET", "/me/recorrido");
          expect(rec.status).toBe(200);
          expect(findForbiddenKeys(rec.body, HR1_FORBIDDEN)).toEqual([]);
          expect(rec.body.semanas.every((s) => s.sesionesHechas === 0 && s.trabajoKg === 0)).toBe(true);
          if (t.linked) {
            const prs = await coach.req<PrCandidate[]>("GET", `/athletes/${t.id}/pr-candidates`);
            expect(prs.status).toBe(200);
            expect(prs.body, `[${stepLabel}] PR candidates must not bleed across cycles`).toEqual([]);
          }
        }

        // Coach-visible cycle redaction invariant
        if (t.linked) {
          const cyc = await coach.req<Record<string, unknown>>("GET", `/athletes/${t.id}/cycle`);
          if (cyc.status === 200) {
            expect(findForbiddenKeys(cyc.body, CYCLE_FORBIDDEN), `[${stepLabel}] coach cycle must redact raw fields`).toEqual([]);
          }
        }
      }
    }

    async function completeSession(
      cli: AgentClient,
      sh: ShadowState,
      week: number,
      sessionIdx: number,
      fecha: string,
      opts: { kgOverride?: number } = {},
    ): Promise<{ status: number; body: unknown }> {
      const list = await cli.req<SessionView[]>("GET", `/me/sessions?week=${week}`);
      const sess = list.body.find((s) => s.sessionIdx === sessionIdx);
      const ex = sess?.exercises[0];
      const kg = opts.kgOverride ?? Math.max(20, ex?.targetKg ?? 60);
      const actuals = [
        {
          order: 0,
          movementId: ex?.movementId ?? "arranque",
          done: true,
          kg,
          reps: 2,
          sets: [{ kg, reps: 2, done: true }],
        },
      ];
      const res = await cli.req("PUT", `/me/session/${week}/${sessionIdx}`, { fecha, actuals });
      if (res.status === 200) {
        sh.activeSessionsDone++;
        sh.everLoggedDayOrSession = true;
      }
      return res;
    }

    async function assignCoachPlan(
      sh: ShadowState,
      macroId: string,
      startDate: string,
      rms = { arranque: 75, envion: 95, sentadilla: 120, frente: 105 },
    ): Promise<number> {
      const prevComps = await coach.req<Array<{ name: string; week: number; date?: string }>>("GET", `/athletes/${sh.athleteId}/comps`);
      for (const c of prevComps.body) {
        if (c.date && c.date < startDate) sh.expiredCompNames.add(c.name);
      }
      const res = await coach.req("PUT", `/athletes/${sh.athleteId}/plan`, {
        atletaId: sh.athleteId,
        macroId,
        startWeek: 1,
        startDate,
        rms,
        comps: [],
      });
      if (res.status === 200) {
        if (sh.hasPlan && sh.activeSessionsDone > 0) sh.expectedArchivedCycles++;
        sh.hasPlan = true;
        sh.planStartDate = startDate;
        sh.currentMacroId = macroId;
        sh.activeSessionsDone = 0;
      }
      return res.status;
    }

    // ── Phase A: Explicit Edge-Case Scripted Transitions ───────────────────────
    const fSh = shadows.get(femaleMe.body.athleteId)!;
    const mSh = shadows.get(maleMe.body.athleteId)!;
    const sSh = shadows.get(selfMe.body.athleteId)!;

    // Step 0: Strictly virgin check
    await assertInvariants("virgin-day-0");

    // Step 1: Zero-session re-assignment (must NOT create 0/N MacroHistory row)
    expect(await assignCoachPlan(fSh, "coreano-5d", START_ISO)).toBe(200);
    await coach.req("PUT", `/athletes/${fSh.athleteId}/comps`, [
      { name: "C1-Expired-Comp", week: 3, date: addDaysIso(START_ISO, 20) },
    ]);
    expect(await assignCoachPlan(fSh, "ruso-5d", START_ISO)).toBe(200);
    await assertInvariants("zero-session-reassignment", fSh.athleteId);

    // Step 2: Partial cycle + PR lift + check-in -> Cycle 2 transition
    expect(await assignCoachPlan(fSh, "coreano-5d", START_ISO)).toBe(200);
    expect(
      (
        await female.req("PUT", "/me/daylog", {
          fatiga: 2,
          dolor: 1,
          estres: 2,
          humor: 5,
          motivacion: 5,
          sueno: 4,
          weight: 63.5,
        })
      ).status,
    ).toBe(200);
    fSh.everLoggedDayOrSession = true;

    // Complete 3 sessions on consecutive days, 3rd one with a PR (>75kg arranque)
    expect((await completeSession(female, fSh, 1, 0, START_ISO)).status).toBe(200);
    setVirtualIso(addDaysIso(START_ISO, 1));
    expect((await completeSession(female, fSh, 1, 1, addDaysIso(START_ISO, 1))).status).toBe(200);
    setVirtualIso(addDaysIso(START_ISO, 2));
    expect((await completeSession(female, fSh, 1, 2, addDaysIso(START_ISO, 2), { kgOverride: 82 })).status).toBe(200);

    const prRes = await coach.req<PrCandidate[]>("GET", `/athletes/${fSh.athleteId}/pr-candidates`);
    expect(prRes.status).toBe(200);
    expect(prRes.body.some((c) => c.kg >= 82)).toBe(true);
    expect(
      (
        await coach.req("PUT", `/athletes/${fSh.athleteId}/rms`, {
          updates: [{ lift: "arranque", kg: 82 }],
          reason: "pr",
        })
      ).status,
    ).toBe(200);
    await assertInvariants("cycle1-partial-with-pr");

    // Advance to Jan 17, 2028 -> assign Cycle 2 (bulgaro-6d AM/PM) WITHOUT removing old C1-Expired-Comp!
    const c2Start = "2028-01-17";
    await advanceClock(c2Start);
    expect(await assignCoachPlan(fSh, "bulgaro-6d", c2Start, { arranque: 82, envion: 100, sentadilla: 128, frente: 112 })).toBe(200);
    await assertInvariants("cycle2-bulgaro-after-partial-cycle1", fSh.athleteId);

    // Step 3: Moved competition & D8 re-periodization check on Bulgaro & Coreano
    // Leap day 2028-02-29 check-in + AM/PM double sessions on exact leap day!
    await advanceClock("2028-02-29");
    const dlLeap = await female.req<{ entry: { date: string } }>("PUT", "/me/daylog", {
      fatiga: 2,
      dolor: 2,
      estres: 2,
      humor: 4,
      motivacion: 4,
      sueno: 4,
      weight: 63.2,
    });
    expect(dlLeap.status).toBe(200);
    expect(dlLeap.body.entry.date).toBe("2028-02-29");
    // Check bulgaro AM/PM sessions on week 1 day 1
    const bulW1 = await female.req<SessionView[]>("GET", "/me/sessions?week=1");
    expect(bulW1.body.length).toBeGreaterThanOrEqual(2);
    expect((await completeSession(female, fSh, 1, 0, "2028-02-29")).status).toBe(200);
    expect((await completeSession(female, fSh, 1, 1, "2028-02-29")).status).toBe(200); // AM/PM same date!
    const heatLeap = await female.req<MeHeatDays>("GET", "/me/heatdays");
    expect(heatLeap.status).toBe(200);
    const leapCell = heatLeap.body.weeks.flatMap((w) => w.days).find((d) => d.iso === "2028-02-29");
    expect(leapCell?.trained).toBe(true);
    await assertInvariants("leap-day-2028-02-29-ampm");

    // Step 4: Anular / Desanular + DiaBloqueado + FechaOcupada + Cycle privacy
    // Assign male athlete a non-AM/PM macro to test 1xfecha & day-sequence gate
    expect(await assignCoachPlan(mSh, "coreano-5d", "2028-02-28")).toBe(200);
    // Out-of-order day 2 before day 1 -> 409 dia_bloqueado
    const blocked = await completeSession(male, mSh, 1, 1, "2028-02-29");
    expect(blocked.status).toBe(409);
    // Skip (anular) day 1 (idx 0) -> unlocks day 2 (idx 1)
    expect((await male.req("POST", "/me/session/1/0/anular")).status).toBe(200);
    expect((await completeSession(male, mSh, 1, 1, "2028-02-29")).status).toBe(200);
    // Desanular day 1 -> back to pending (can complete on another date)
    expect((await male.req("DELETE", "/me/session/1/0/anular")).status).toBe(200);
    // Same date on non-AM/PM macro -> 409 fecha_ocupada
    const dupFecha = await completeSession(male, mSh, 1, 0, "2028-02-29");
    expect(dupFecha.status).toBe(409);
    // Different date succeeds
    expect((await completeSession(male, mSh, 1, 0, "2028-02-28")).status).toBe(200);
    // Male cycle gate -> 403
    expect(
      (
        await male.req("PUT", "/me/cycle", {
          share: "full",
          state: "regular",
          lastPeriodStart: "2028-02-01",
          cycleLengthDays: 28,
          consent: true,
        })
      ).status,
    ).toBe(403);
    // Female cycle opt-in: no consent -> 400; consent -> 200; coach reads redacted; revoke -> 404
    expect(
      (
        await female.req("PUT", "/me/cycle", {
          share: "full",
          state: "regular",
          lastPeriodStart: "2028-02-20",
          cycleLengthDays: 28,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await female.req("PUT", "/me/cycle", {
          share: "full",
          state: "regular",
          lastPeriodStart: "2028-02-20",
          cycleLengthDays: 28,
          consent: true,
        })
      ).status,
    ).toBe(200);
    await assertInvariants("cycle-privacy-redacted");
    expect((await female.req("DELETE", "/me/cycle")).status).toBe(200);
    expect((await coach.req("GET", `/athletes/${fSh.athleteId}/cycle`)).status).toBe(404);

    // Step 5: Self-coached multi-cycle transition (POST /me/plan)
    expect(
      (
        await selfAthlete.req("POST", "/me/plan", {
          macroId: "chino-5d",
          startDate: "2028-02-28",
          rms: { arranque: 60, envion: 75, sentadilla: 95, frente: 82 },
        })
      ).status,
    ).toBe(200);
    sSh.hasPlan = true;
    sSh.planStartDate = "2028-02-28";
    expect((await completeSession(selfAthlete, sSh, 1, 0, "2028-02-29")).status).toBe(200);
    await advanceClock("2028-03-27");
    expect(
      (
        await selfAthlete.req("POST", "/me/plan", {
          macroId: "coreano-5d",
          startDate: "2028-03-27",
          rms: { arranque: 62, envion: 77, sentadilla: 98, frente: 84 },
        })
      ).status,
    ).toBe(200);
    sSh.expectedArchivedCycles++;
    sSh.activeSessionsDone = 0;
    sSh.planStartDate = "2028-03-27";
    await assertInvariants("self-coach-cycle2", sSh.athleteId);

    // Step 6: Coach billing expiry & renewal (with BILLING_ENFORCE=true)
    const prevBillingEnv = process.env.BILLING_ENFORCE;
    process.env.BILLING_ENFORCE = "true";
    try {
      await prisma.subscription.update({
        where: { coachId: coachMe.body.coachId },
        data: { status: "past_due", currentPeriodEnd: new Date(Date.now() - 86_400_000) },
      });
      // Expired subscription -> 402 on coach writes, 200 on coach reads & athlete writes
      expect(
        (
          await coach.req("PUT", `/athletes/${mSh.athleteId}/comps`, [
            { name: "FutureOpen", week: 8, date: "2028-04-20" },
          ])
        ).status,
      ).toBe(402);
      expect((await coach.req("GET", "/roster")).status).toBe(200);
      expect(
        (
          await female.req("PUT", "/me/daylog", {
            fatiga: 2,
            dolor: 1,
            estres: 1,
            humor: 5,
            motivacion: 5,
            sueno: 5,
          })
        ).status,
      ).toBe(200);
      // Renew -> 200 on coach writes
      await prisma.subscription.update({
        where: { coachId: coachMe.body.coachId },
        data: { status: "active", currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) },
      });
      expect(
        (
          await coach.req("PUT", `/athletes/${mSh.athleteId}/comps`, [
            { name: "FutureOpen", week: 8, date: "2028-04-20" },
          ])
        ).status,
      ).toBe(200);
    } finally {
      if (prevBillingEnv === undefined) delete process.env.BILLING_ENFORCE;
      else process.env.BILLING_ENFORCE = prevBillingEnv;
    }

    // Step 7: Concurrent Promise.all double-submits (must NEVER 500 or P2002!)
    // 7a. Two simultaneous savePlan calls right after female completed sessions -> at most 1 archived cycle, ZERO P2002!
    const concurrentPlanPayloads = [
      {
        atletaId: fSh.athleteId,
        macroId: "chino-5d",
        startWeek: 1,
        startDate: "2028-03-27",
        rms: { arranque: 82, envion: 100, sentadilla: 128, frente: 112 },
        comps: [],
      },
      {
        atletaId: fSh.athleteId,
        macroId: "chino-5d",
        startWeek: 1,
        startDate: "2028-03-27",
        rms: { arranque: 82, envion: 100, sentadilla: 128, frente: 112 },
        comps: [],
      },
    ];
    const [pA, pB] = await Promise.all([
      coach.req("PUT", `/athletes/${fSh.athleteId}/plan`, concurrentPlanPayloads[0]),
      coach.req("PUT", `/athletes/${fSh.athleteId}/plan`, concurrentPlanPayloads[1]),
    ]);
    expect(pA.status, `concurrent savePlan #1 got ${pA.status}: ${pA.raw}`).toBe(200);
    expect(pB.status, `concurrent savePlan #2 got ${pB.status}: ${pB.raw}`).toBe(200);
    if (fSh.activeSessionsDone > 0) fSh.expectedArchivedCycles++;
    fSh.activeSessionsDone = 0;
    fSh.planStartDate = "2028-03-27";
    fSh.currentMacroId = "chino-5d";
    await assertInvariants("concurrent-savePlan-double-submit", fSh.athleteId);

    // 7b. Two simultaneous PUT /me/session on DIFFERENT weeks with the SAME date (non-AM/PM)!
    // Exactly one succeeds (200) and the other returns 409 fecha_ocupada — NEVER both 200 and NEVER 500!
    const fW1 = await female.req<SessionView[]>("GET", "/me/sessions?week=1");
    const fW2 = await female.req<SessionView[]>("GET", "/me/sessions?week=2");
    const exW1 = fW1.body[0]?.exercises[0]?.movementId ?? "arranque";
    const exW2 = fW2.body[0]?.exercises[0]?.movementId ?? "arranque";
    const raceDate = "2028-03-28";
    await advanceClock(raceDate);
    const [sRace1, sRace2] = await Promise.all([
      female.req("PUT", "/me/session/1/0", {
        fecha: raceDate,
        actuals: [{ order: 0, movementId: exW1, done: true, kg: 60, reps: 2 }],
      }),
      female.req("PUT", "/me/session/2/0", {
        fecha: raceDate,
        actuals: [{ order: 0, movementId: exW2, done: true, kg: 62, reps: 2 }],
      }),
    ]);
    const raceStatuses = [sRace1.status, sRace2.status].sort((a, b) => a - b);
    expect(raceStatuses, `concurrent same-date non-AM/PM must serialize to [200, 409], got ${JSON.stringify(raceStatuses)}`).toEqual([200, 409]);
    fSh.activeSessionsDone++;
    await assertInvariants("concurrent-same-date-session");

    // ── Phase B: >= 100 Deterministic Randomized Transitions Across Remainder of Leap Year ──
    const MACROS = ["coreano-5d", "chino-5d", "ruso-5d", "bulgaro-6d", "polaco-5d"] as const;
    const TOTAL_RANDOM_STEPS = 105;
    let curDayOffset = 115; // ~March 31, 2028 -> step to ~Dec 7, 2028 (day 366)
    const maleNextSessionByWeek = new Map<number, number>();
    const femaleNextSessionByWeek = new Map<number, number>();
    maleNextSessionByWeek.set(1, 2);

    for (let step = 0; step < TOTAL_RANDOM_STEPS; step++) {
      curDayOffset = Math.min(366, curDayOffset + (rng() < 0.7 ? 2 : 3));
      const todayIso = await advanceClock(addDaysIso(START_ISO, curDayOffset));
      const useFemale = rng() < 0.6;
      const cli = useFemale ? female : male;
      const sh = useFemale ? fSh : mSh;
      const nextByWeek = useFemale ? femaleNextSessionByWeek : maleNextSessionByWeek;
      const roll = rng();

      if (roll < 0.35) {
        // Daily check-in (some days skip weight)
        const payload: Record<string, number> = {
          fatiga: 1 + Math.floor(rng() * 5),
          dolor: 1 + Math.floor(rng() * 5),
          estres: 1 + Math.floor(rng() * 5),
          humor: 1 + Math.floor(rng() * 5),
          motivacion: 1 + Math.floor(rng() * 5),
          sueno: 1 + Math.floor(rng() * 5),
        };
        if (rng() < 0.75) payload.weight = Number(((useFemale ? 63 : 81) + (rng() - 0.5) * 2).toFixed(1));
        const res = await cli.req("PUT", "/me/daylog", payload);
        expect(res.status).toBe(200);
        sh.everLoggedDayOrSession = true;
      } else if (roll < 0.7) {
        // Log next sequential workout in current plan week (or anular / desanular)
        const plan = await cli.req<MePlanView>("GET", "/me/plan");
        const w = plan.body.plan?.currentWeek ?? 1;
        const sessions = await cli.req<SessionView[]>("GET", `/me/sessions?week=${w}`);
        const firstPending = sessions.body.find((s) => !s.fecha && !s.anulado && s.exercises.length > 0);
        if (firstPending) {
          if (rng() < 0.15) {
            const anRes = await cli.req("POST", `/me/session/${w}/${firstPending.sessionIdx}/anular`);
            if (anRes.status === 200 && rng() < 0.4) {
              await cli.req("DELETE", `/me/session/${w}/${firstPending.sessionIdx}/anular`);
            }
          } else {
            const prBoost = rng() < 0.1 ? 15 : 0;
            const ex = firstPending.exercises[0]!;
            const res = await completeSession(cli, sh, w, firstPending.sessionIdx, todayIso, {
              kgOverride: Math.max(25, (ex.targetKg ?? 60) + prBoost),
            });
            // If another session happened today, try yesterday
            if (res.status === 409) {
              await completeSession(cli, sh, w, firstPending.sessionIdx, addDaysIso(todayIso, -1));
            }
          }
          nextByWeek.set(w, (nextByWeek.get(w) ?? 0) + 1);
        }
      } else if (roll < 0.84) {
        // Coach edits competitions (moving target date closer or further) -> exercises D8 reperiodizeFuture
        const daysOut = rng() < 0.25 ? -5 : 14 + Math.floor(rng() * 60);
        const compDate = addDaysIso(todayIso, daysOut);
        const compName = daysOut < 0 ? `PastComp-${step}` : `TargetOpen-${step}`;
        const prevComps = await coach.req<Array<{ name: string; week: number; date?: string }>>("GET", `/athletes/${sh.athleteId}/comps`);
        for (const c of prevComps.body) {
          if (sh.planStartDate && c.date && c.date < sh.planStartDate) sh.expiredCompNames.add(c.name);
        }
        const compsPayload = compDate >= (sh.planStartDate ?? START_ISO)
          ? [{ name: compName, week: 12, date: compDate }]
          : prevComps.body;
        const res = await coach.req("PUT", `/athletes/${sh.athleteId}/comps`, compsPayload);
        expect(res.status).toBe(200);
      } else if (roll < 0.94) {
        // Coach re-assigns macrocycle (either partial cycle or 0-session cycle) -> archives previous if sessionsDone > 0!
        const nextMacro = MACROS[Math.floor(rng() * MACROS.length)]!;
        expect(MACROCYCLES.some((m) => m.id === nextMacro)).toBe(true);
        const st = await assignCoachPlan(sh, nextMacro, todayIso, {
          arranque: useFemale ? 84 : 108,
          envion: useFemale ? 104 : 132,
          sentadilla: useFemale ? 132 : 168,
          frente: useFemale ? 114 : 145,
        });
        expect(st).toBe(200);
        nextByWeek.clear();
        await assertInvariants(`rand-step-${step}-reassign`, sh.athleteId);
        continue;
      } else {
        // Female toggles menstrual cycle share/state & male tries illegal write
        if (useFemale) {
          await female.req("PUT", "/me/cycle", {
            share: rng() < 0.5 ? "full" : "min",
            state: "regular",
            lastPeriodStart: addDaysIso(todayIso, -18),
            cycleLengthDays: 28,
            consent: true,
          });
        } else {
          const bad = await male.req("PUT", "/me/cycle", { share: "min", state: "regular", consent: true });
          expect(bad.status).toBe(403);
        }
      }

      await assertInvariants(`rand-step-${step}`);
    }

    // Final end-of-year (day 366 = 2028-12-07) cross-check
    expect(fSh.expectedArchivedCycles).toBeGreaterThanOrEqual(2);
    const finalHeat = await female.req<MeHeatDays>("GET", "/me/heatdays");
    expect(finalHeat.status).toBe(200);
    // Heatdays must still preserve sessions from earlier archived cycles
    const totalHeatSessions = finalHeat.body.weeks
      .flatMap((w) => w.days)
      .reduce((acc, d) => acc + (d.sessions ?? 0), 0);
    expect(totalHeatSessions).toBeGreaterThanOrEqual(4);
  });
});
