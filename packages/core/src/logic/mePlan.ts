import type { MacrocyclePhase, MePlanView, Plan } from "../types";
import { MACROCYCLES, phaseForWeek } from "../data/macrocycles";
import { availableWeeksToComp, weekOfDate } from "./schedule";
import { buildAdaptivePlan, effectiveTotalWeeks } from "./adaptivePlan";

type ViewPhase = NonNullable<MePlanView["plan"]>["phases"][number];

function toViewPhase(p: MacrocyclePhase, from = p.weeks[0], to = p.weeks[1]): ViewPhase {
  return {
    key: p.key, name: p.name, from, to,
    imr: p.imrPct[1], imrLo: p.imrPct[0], imrHi: p.imrPct[1], volRel: p.volRel, focus: p.focus,
  };
}

/** Build the athlete-facing plan view: current week (anchored to the plan's startDate, falling
 *  back to startWeek), current phase, the phase ribbon, and the upcoming competitions. Pure: the
 *  caller passes the server's `today`. Returns `plan: null` when there is no plan or no macro. */
export function buildMePlanView(
  athlete: { nombre: string; iniciales: string; sexo: "M" | "F" },
  plan: Plan | undefined,
  today: string,
): MePlanView {
  if (!plan) return { athlete, plan: null };
  const macro = MACROCYCLES.find((m) => m.id === plan.macroId);
  if (!macro) return { athlete, plan: null };

  const compWeeks = plan.startDate != null
    ? plan.comps.map((c) => c.date).filter((d): d is string => d != null && d >= plan.startDate!).map((d) => availableWeeksToComp(plan.startDate!, d))
    : [];
  const totalWeeks = Math.max(effectiveTotalWeeks(macro, compWeeks), 1);
  const currentWeek = plan.startDate
    ? weekOfDate(plan.startDate, today, totalWeeks)
    : Math.min(Math.max(plan.startWeek, 1), totalWeeks);

  let phases: ViewPhase[];
  let currentPhaseObj: MacrocyclePhase | null | undefined;
  if (compWeeks.length > 0) {
    const adapted = buildAdaptivePlan(macro, compWeeks);
    const phaseMeta = new Map(macro.phaseProfile.map((p) => [p.key, p]));
    phases = [];
    for (const pw of adapted) {
      const meta = phaseMeta.get(pw.phaseKey) ?? macro.phaseProfile[macro.phaseProfile.length - 1];
      if (!meta) continue;
      const last = phases[phases.length - 1];
      if (last && last.key === pw.phaseKey && last.to + 1 === pw.week) {
        last.to = pw.week;
      } else {
        phases.push(toViewPhase(meta, pw.week, pw.week));
      }
    }
    const curKey = (adapted.find((w) => w.week === currentWeek) ?? adapted[adapted.length - 1])?.phaseKey;
    currentPhaseObj = (curKey ? phaseMeta.get(curKey) : undefined) ?? phaseForWeek(macro, currentWeek);
  } else {
    phases = macro.phaseProfile.map((p) => toViewPhase(p));
    currentPhaseObj = phaseForWeek(macro, currentWeek);
  }

  const comps = plan.comps
    .filter((c) => {
      if (plan.startDate != null && c.date != null) return c.date >= plan.startDate;
      return c.week >= 1 && c.week <= totalWeeks;
    })
    .map((c) => ({
      name: c.name,
      week:
        plan.startDate != null && c.date != null
          ? Math.min(totalWeeks, Math.max(1, availableWeeksToComp(plan.startDate, c.date)))
          : c.week,
    }));

  return {
    athlete,
    plan: {
      macroId: macro.id,
      macroName: macro.name,
      totalWeeks,
      currentWeek,
      currentPhase: currentPhaseObj?.name ?? "",
      currentPhaseKey: currentPhaseObj?.key ?? "",
      ...(plan.startDate ? { startDate: plan.startDate } : {}),
      // `imr` (= imrPct[1], the phase's high-end IMR) drives the ribbon fill in MacroRibbon;
      // imrLo/imrHi expose the full corridor for the meso detail sheet. Invariant: imrHi === imr
      // (both imrPct[1]) — `imr` is the legacy ribbon field, `imrHi` reads as a pair with imrLo.
      // volRel/focus also power the sheet. All athlete-safe: intensity %, never RPE.
      phases,
      comps,
    },
  };
}
