/**
 * Dual-Engine Parity Full-Lifecycle Invariant Suite (LocalRepository + LocalMeClient).
 *
 * Starts from a 100% virgin MemStorage (never calls repo.init()) and runs the exact
 * same deterministic SEED=20261207 leap-year (2027-12-07 -> 2028-12-07) transitions
 * and >= 100 randomized + edge-case sequences as the virgin-Postgres API suite,
 * asserting identical 5 hard invariants after every step.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  MACROCYCLES,
  MacroHistoryViewSchema,
  MePlanViewSchema,
  MonitorSeriesSchema,
  type Atleta,
  type MePlanView,
  type MonitorSeries,
  type MacroHistoryView,
  type SessionView,
} from "@holy-oly/core";
import { MemStorage } from "../test-utils/MemStorage";
import { JsonStore } from "./storage";
import { KEYS } from "./keys";
import { LocalRepository } from "./LocalRepository";
import { LocalMeClient } from "./LocalMeClient";
import { FechaOcupadaError, DiaBloqueadoError } from "./fechaError";

const SEED = 20261207;
const START_ISO = "2027-12-07";

const RealDate = Date;
let clockOffsetMs = 0;
let currentIso = START_ISO;

function addDaysIso(startIso: string, days: number): string {
  const baseMs = RealDate.parse(`${startIso}T12:00:00Z`);
  return new RealDate(baseMs + days * 86_400_000).toISOString().slice(0, 10);
}

function setVirtualIso(iso: string): string {
  currentIso = iso;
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

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function findForbiddenKeys(obj: unknown, forbidden: Set<string>, trail = "$"): string[] {
  if (obj == null || typeof obj !== "object") return [];
  if (Array.isArray(obj)) {
    return obj.flatMap((item, i) => findForbiddenKeys(item, forbidden, `${trail}[${i}]`));
  }
  const hits: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (forbidden.has(k.toLowerCase()) && v !== undefined) hits.push(`${trail}.${k}`);
    hits.push(...findForbiddenKeys(v, forbidden, `${trail}.${k}`));
  }
  return hits;
}

function collectNonFiniteNumbers(obj: unknown, trail = "$"): string[] {
  if (typeof obj === "number") return Number.isFinite(obj) ? [] : [trail];
  if (obj == null || typeof obj !== "object") return [];
  if (Array.isArray(obj)) return obj.flatMap((item, i) => collectNonFiniteNumbers(item, `${trail}[${i}]`));
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => collectNonFiniteNumbers(v, `${trail}.${k}`));
}

interface ShadowState {
  athleteId: string;
  nombre: string;
  hasPlan: boolean;
  planStartDate?: string;
  activeSessionsDone: number;
  expectedArchivedCycles: number;
  everLoggedDayOrSession: boolean;
  expiredCompNames: Set<string>;
}

describe("Offline dual-engine lifecycle parity (LocalRepository + LocalMeClient)", () => {
  let restoreClock: () => void;

  beforeAll(() => {
    restoreClock = installVirtualClock();
    setVirtualIso(START_ISO);
  });

  afterAll(() => {
    restoreClock?.();
  });

  it("enforces all 5 lifecycle invariants across 1 leap year & >=100 random/edge steps without init()", async () => {
    const store = new MemStorage();
    const json = new JsonStore(store);
    const roster: Atleta[] = [
      { id: "lf", nombre: "Lucia F.", iniciales: "LF", nivel: "intermediate", sexo: "F", compite: true },
      { id: "mm", nombre: "Mateo M.", iniciales: "MM", nivel: "intermediate", sexo: "M", compite: true },
      { id: "sf", nombre: "Sofia Self", iniciales: "SF", nivel: "beginner", sexo: "F", compite: false },
    ];
    // Strictly virgin store: only roster identities exist, ZERO series/plans/logs/history.
    json.set(KEYS.roster, roster);

    const repo = new LocalRepository(store);
    const female = new LocalMeClient("lf", store, () => currentIso);
    const male = new LocalMeClient("mm", store, () => currentIso);
    const selfClient = new LocalMeClient("sf", store, () => currentIso);
    const clients = new Map<string, LocalMeClient>([
      ["lf", female],
      ["mm", male],
      ["sf", selfClient],
    ]);

    const shadows = new Map<string, ShadowState>([
      ["lf", { athleteId: "lf", nombre: "Lucia F.", hasPlan: false, activeSessionsDone: 0, expectedArchivedCycles: 0, everLoggedDayOrSession: false, expiredCompNames: new Set() }],
      ["mm", { athleteId: "mm", nombre: "Mateo M.", hasPlan: false, activeSessionsDone: 0, expectedArchivedCycles: 0, everLoggedDayOrSession: false, expiredCompNames: new Set() }],
      ["sf", { athleteId: "sf", nombre: "Sofia Self", hasPlan: false, activeSessionsDone: 0, expectedArchivedCycles: 0, everLoggedDayOrSession: false, expiredCompNames: new Set() }],
    ]);

    const HR1_FORBIDDEN = new Set(["rpe", "acwr"]);
    const CYCLE_FORBIDDEN = new Set(["state", "lastperiodstart", "cyclelengthdays"]);

    async function assertInvariants(stepLabel: string, justAssignedId?: string): Promise<void> {
      for (const sh of shadows.values()) {
        const cli = clients.get(sh.athleteId)!;
        const planView: MePlanView = await cli.getMePlan();
        expect(MePlanViewSchema.safeParse(planView).success, `[${stepLabel}] MePlanViewSchema`).toBe(true);
        expect(findForbiddenKeys(planView, HR1_FORBIDDEN), `[${stepLabel}] plan HR-1`).toEqual([]);

        if (sh.hasPlan) {
          expect(planView.plan, `[${stepLabel}] plan should exist for ${sh.nombre}`).not.toBeNull();
          const p = planView.plan!;
          expect(p.currentWeek).toBeGreaterThanOrEqual(1);
          expect(p.currentWeek).toBeLessThanOrEqual(p.totalWeeks);
          for (const c of p.comps) {
            expect(c.week).toBeGreaterThanOrEqual(1);
            expect(c.week, `[${stepLabel}] comp ${c.name} week <= totalWeeks (${p.totalWeeks})`).toBeLessThanOrEqual(p.totalWeeks);
            expect(sh.expiredCompNames.has(c.name), `[${stepLabel}] expired comp "${c.name}" leaked into active CaminoCard`).toBe(false);
          }
        } else {
          expect(planView.plan).toBeNull();
        }

        // 2. MacroHistory
        const mhMe: MacroHistoryView = await cli.getMeMacroHistory();
        const mhCoach: MacroHistoryView = await repo.getMacroHistory(sh.athleteId);
        expect(MacroHistoryViewSchema.safeParse(mhMe).success).toBe(true);
        expect(mhMe.cyclesDone, `[${stepLabel}] cyclesDone for ${sh.nombre}`).toBe(sh.expectedArchivedCycles);
        expect(mhCoach.cyclesDone).toBe(mhMe.cyclesDone);
        const ordinals = mhMe.entries.map((e) => e.ordinal);
        expect(new Set(ordinals).size).toBe(ordinals.length);
        for (const e of mhMe.entries) {
          expect(e.sessionsDone).toBeGreaterThan(0);
          expect(e.startDate <= e.endDate).toBe(true);
        }

        // 3. Honest Derived Series
        const meSeries: MonitorSeries | undefined = await cli.getMeSeries();
        const coachSeries: MonitorSeries | undefined = await repo.getSeries(sh.athleteId);
        if (!sh.everLoggedDayOrSession) {
          expect(meSeries, `[${stepLabel}] empty athlete getMeSeries must be undefined`).toBeUndefined();
          expect(coachSeries, `[${stepLabel}] empty athlete getSeries must be undefined`).toBeUndefined();
        } else {
          expect(meSeries, `[${stepLabel}] athlete with logs must derive getMeSeries`).toBeDefined();
          expect(coachSeries, `[${stepLabel}] coach must derive getSeries`).toBeDefined();
          expect(MonitorSeriesSchema.safeParse(meSeries).success, `[${stepLabel}] MonitorSeriesSchema`).toBe(true);
          expect(collectNonFiniteNumbers(meSeries)).toEqual([]);
          expect(meSeries!.hrv, `[${stepLabel}] must not fabricate HRV`).toEqual([]);
          expect(meSeries!.hrvBase).toBe(0);
          expect(meSeries!.rhr, `[${stepLabel}] must not fabricate RHR`).toEqual([]);
          expect(meSeries!.rhrBase).toBe(0);
          expect(findForbiddenKeys(meSeries, HR1_FORBIDDEN)).toEqual([]);
        }

        // 4. Isolation on newly assigned cycle
        if (justAssignedId === sh.athleteId && sh.hasPlan) {
          const w1: SessionView[] = await cli.getMeSessions(1);
          expect(findForbiddenKeys(w1, HR1_FORBIDDEN)).toEqual([]);
          for (const s of w1) {
            expect(s.fecha, `[${stepLabel}] stale fecha on new cycle`).toBeUndefined();
            expect(s.anulado, `[${stepLabel}] stale anulado on new cycle`).toBeUndefined();
            for (const ex of s.exercises) {
              expect(ex.actual, `[${stepLabel}] stale actual on new cycle`).toBeUndefined();
            }
          }
          const rec = await cli.getMeRecorrido();
          expect(findForbiddenKeys(rec, HR1_FORBIDDEN)).toEqual([]);
          expect(rec.semanas.every((w) => w.sesionesHechas === 0 && w.trabajoKg === 0)).toBe(true);
          const prs = await repo.getPrCandidates(sh.athleteId);
          expect(prs, `[${stepLabel}] stale PR candidates from prior cycle`).toEqual([]);
        }

        // 5. Coach cycle redaction
        const cycCtx = await repo.getCycleContext(sh.athleteId);
        if (cycCtx) {
          expect(findForbiddenKeys(cycCtx, CYCLE_FORBIDDEN)).toEqual([]);
        }
      }
    }

    async function completeSession(
      cli: LocalMeClient,
      sh: ShadowState,
      week: number,
      sessionIdx: number,
      fecha: string,
      kgOverride?: number,
    ): Promise<void> {
      const list = await cli.getMeSessions(week);
      const sess = list.find((s) => s.sessionIdx === sessionIdx);
      const ex = sess?.exercises[0];
      const kg = kgOverride ?? Math.max(20, ex?.targetKg ?? 60);
      await cli.putMeSession(week, sessionIdx, {
        fecha,
        actuals: [{ order: 0, movementId: ex?.movementId ?? "arranque", done: true, kg, reps: 2, sets: [{ kg, reps: 2, done: true }] }],
      });
      sh.activeSessionsDone++;
      sh.everLoggedDayOrSession = true;
    }

    async function assignCoachPlan(
      sh: ShadowState,
      macroId: string,
      startDate: string,
      rms = { arranque: 75, envion: 95, sentadilla: 120, frente: 105 },
    ): Promise<void> {
      const prevComps = await repo.getComps(sh.athleteId);
      for (const c of prevComps) {
        if (c.date && c.date < startDate) sh.expiredCompNames.add(c.name);
      }
      await repo.savePlan({ atletaId: sh.athleteId, macroId, startWeek: 1, startDate, rms, comps: [] });
      if (sh.hasPlan && sh.activeSessionsDone > 0) sh.expectedArchivedCycles++;
      sh.hasPlan = true;
      sh.planStartDate = startDate;
      sh.activeSessionsDone = 0;
    }

    const lf = shadows.get("lf")!;
    const mm = shadows.get("mm")!;
    const sf = shadows.get("sf")!;

    // Virgin check
    await assertInvariants("virgin-day-0");

    // Zero-session re-assignment
    await assignCoachPlan(lf, "coreano-5d", START_ISO);
    await repo.setComps("lf", [{ name: "C1-Expired-Comp", week: 3, date: addDaysIso(START_ISO, 20) }]);
    await assignCoachPlan(lf, "ruso-5d", START_ISO);
    await assertInvariants("zero-session-reassignment", "lf");

    // Partial cycle + check-in + PR -> Cycle 2 transition
    await assignCoachPlan(lf, "coreano-5d", START_ISO);
    await female.putDayLog({ fatiga: 2, dolor: 1, estres: 2, humor: 5, motivacion: 5, sueno: 4, weight: 63.5 });
    lf.everLoggedDayOrSession = true;
    await completeSession(female, lf, 1, 0, START_ISO);
    setVirtualIso(addDaysIso(START_ISO, 1));
    await completeSession(female, lf, 1, 1, addDaysIso(START_ISO, 1));
    setVirtualIso(addDaysIso(START_ISO, 2));
    await completeSession(female, lf, 1, 2, addDaysIso(START_ISO, 2), 82);
    expect((await repo.getPrCandidates("lf")).some((c) => c.kg >= 82)).toBe(true);
    await repo.updateRms("lf", [{ lift: "arranque", kg: 82 }], "pr");

    // Cycle 2 (bulgaro-6d) leaving old expired comp
    const c2Start = "2028-01-17";
    setVirtualIso(c2Start);
    await assignCoachPlan(lf, "bulgaro-6d", c2Start, { arranque: 82, envion: 100, sentadilla: 128, frente: 112 });
    await assertInvariants("cycle2-bulgaro-after-partial-cycle1", "lf");

    // Leap day 2028-02-29 + AM/PM double sessions
    setVirtualIso("2028-02-29");
    const leapDl = await female.putDayLog({ fatiga: 2, dolor: 2, estres: 2, humor: 4, motivacion: 4, sueno: 4, weight: 63.2 });
    expect(leapDl.entry.date).toBe("2028-02-29");
    await completeSession(female, lf, 1, 0, "2028-02-29");
    await completeSession(female, lf, 1, 1, "2028-02-29");
    const heatLeap = await female.getMeHeatDays();
    expect(heatLeap.weeks.flatMap((w) => w.days).find((d) => d.iso === "2028-02-29")?.trained).toBe(true);
    await assertInvariants("leap-day-2028-02-29");

    // Day-sequence gate + anular/desanular + 1xfecha + male/female cycle gate
    await assignCoachPlan(mm, "coreano-5d", "2028-02-28");
    await expect(completeSession(male, mm, 1, 1, "2028-02-29")).rejects.toBeInstanceOf(DiaBloqueadoError);
    await male.anularMeSession(1, 0);
    await completeSession(male, mm, 1, 1, "2028-02-29");
    await male.desanularMeSession(1, 0);
    await expect(completeSession(male, mm, 1, 0, "2028-02-29")).rejects.toBeInstanceOf(FechaOcupadaError);
    await completeSession(male, mm, 1, 0, "2028-02-28");

    await expect(male.putMeCycle({ share: "full", state: "regular", consent: true } as never, true)).rejects.toThrow(/cycle_female_only/);
    await expect(female.putMeCycle({ share: "full", state: "regular", lastPeriodStart: "2028-02-20", cycleLengthDays: 28 })).rejects.toThrow(/cycle_consent_required/);
    await female.putMeCycle({ share: "full", state: "regular", lastPeriodStart: "2028-02-20", cycleLengthDays: 28 }, true);
    await assertInvariants("cycle-privacy-local");
    await female.deleteMeCycle();

    // Self-coached cycle 1 -> cycle 2 transition via createMyPlan
    await selfClient.createMyPlan({
      macroId: "chino-5d",
      startDate: "2028-02-28",
      rms: { arranque: 60, envion: 75, sentadilla: 95, frente: 82 },
    });
    sf.hasPlan = true;
    sf.planStartDate = "2028-02-28";
    await completeSession(selfClient, sf, 1, 0, "2028-02-29");
    setVirtualIso("2028-03-27");
    await selfClient.createMyPlan({
      macroId: "coreano-5d",
      startDate: "2028-03-27",
      rms: { arranque: 62, envion: 77, sentadilla: 98, frente: 84 },
    });
    sf.expectedArchivedCycles++;
    sf.activeSessionsDone = 0;
    sf.planStartDate = "2028-03-27";
    await assertInvariants("self-coach-cycle2-local", "sf");

    // 105 deterministic randomized transitions spanning rest of leap year
    const rng = mulberry32(SEED);
    const MACROS = ["coreano-5d", "chino-5d", "ruso-5d", "bulgaro-6d", "polaco-5d"] as const;
    let dayOffset = 115;

    for (let step = 0; step < 105; step++) {
      dayOffset = Math.min(366, dayOffset + (rng() < 0.7 ? 2 : 3));
      const todayIso = setVirtualIso(addDaysIso(START_ISO, dayOffset));
      const useFemale = rng() < 0.6;
      const cli = useFemale ? female : male;
      const sh = useFemale ? lf : mm;
      const roll = rng();

      if (roll < 0.35) {
        const w = rng() < 0.75 ? Number(((useFemale ? 63 : 81) + (rng() - 0.5) * 2).toFixed(1)) : undefined;
        await cli.putDayLog({
          fatiga: 1 + Math.floor(rng() * 5),
          dolor: 1 + Math.floor(rng() * 5),
          estres: 1 + Math.floor(rng() * 5),
          humor: 1 + Math.floor(rng() * 5),
          motivacion: 1 + Math.floor(rng() * 5),
          sueno: 1 + Math.floor(rng() * 5),
          ...(w !== undefined ? { weight: w } : {}),
        });
        sh.everLoggedDayOrSession = true;
      } else if (roll < 0.7) {
        const plan = await cli.getMePlan();
        const w = plan.plan?.currentWeek ?? 1;
        const sessions = await cli.getMeSessions(w);
        const pending = sessions.find((s) => !s.fecha && !s.anulado && s.exercises.length > 0);
        if (pending) {
          if (rng() < 0.15) {
            await cli.anularMeSession(w, pending.sessionIdx);
            if (rng() < 0.4) await cli.desanularMeSession(w, pending.sessionIdx);
          } else {
            try {
              await completeSession(cli, sh, w, pending.sessionIdx, todayIso);
            } catch (err) {
              if (err instanceof FechaOcupadaError) {
                try {
                  await completeSession(cli, sh, w, pending.sessionIdx, addDaysIso(todayIso, -1));
                } catch {
                  /* both dates occupied in same non-AM/PM week — skip cleanly */
                }
              } else {
                throw err;
              }
            }
          }
        }
      } else if (roll < 0.84) {
        const compDate = addDaysIso(todayIso, 14 + Math.floor(rng() * 60));
        const prevComps = await repo.getComps(sh.athleteId);
        for (const c of prevComps) {
          if (sh.planStartDate && c.date && c.date < sh.planStartDate) sh.expiredCompNames.add(c.name);
        }
        await repo.setComps(sh.athleteId, [{ name: `LocalTarget-${step}`, week: 12, date: compDate }]);
      } else if (roll < 0.94) {
        const nextMacro = MACROS[Math.floor(rng() * MACROS.length)]!;
        expect(MACROCYCLES.some((m) => m.id === nextMacro)).toBe(true);
        await assignCoachPlan(sh, nextMacro, todayIso, {
          arranque: useFemale ? 84 : 108,
          envion: useFemale ? 104 : 132,
          sentadilla: useFemale ? 132 : 168,
          frente: useFemale ? 114 : 145,
        });
        await assertInvariants(`rand-local-${step}-reassign`, sh.athleteId);
        continue;
      } else if (useFemale) {
        await female.putMeCycle({
          share: rng() < 0.5 ? "full" : "min",
          state: "regular",
          lastPeriodStart: addDaysIso(todayIso, -18),
          cycleLengthDays: 28,
        }, true);
      }

      await assertInvariants(`rand-local-${step}`);
    }

    expect(lf.expectedArchivedCycles).toBeGreaterThanOrEqual(2);
    const finalHeat = await female.getMeHeatDays();
    const totalHeatSessions = finalHeat.weeks.flatMap((w) => w.days).reduce((acc, d) => acc + (d.sessions ?? 0), 0);
    expect(totalHeatSessions).toBeGreaterThanOrEqual(4);
  });
});
