import type { DayLog, MonitorSeries, SessionActual } from "../types";
import { mondayOf } from "./schedule";
import { setTonnage } from "./sessionStats";
import { WELLNESS_ITEMS, wellnessScore } from "./wellness";

export interface DeriveSeriesInput {
  dayLogs: readonly DayLog[];
  actuals: readonly SessionActual[];
  weightBand?: [number, number];
  maxWeeks?: number;
}

/**
 * Pure runtime derivation of MonitorSeries from real athlete logs (`DayLog` + `SessionActual`).
 * Used when external wearable `MonitorWeek` rows do not exist.
 *
 * Honesty contract:
 *  - Returns `undefined` if there are ZERO `DayLog`s and ZERO completed `SessionActual`s.
 *  - NEVER fabricates wearable physiology (`hrv: []`, `hrvBase: 0`, `rhr: []`, `rhrBase: 0`) or `imr`/`rpe`.
 *  - All emitted numeric array elements are guaranteed finite (zero `NaN` / `Infinity`).
 */
export function deriveSeriesFromLogs(input: DeriveSeriesInput): MonitorSeries | undefined {
  const maxWeeks = input.maxWeeks ?? 52;
  const doneActuals = input.actuals.filter(
    (a) => a.doneAt != null && (a.done || (a.sets?.some((s) => s.done) ?? false)),
  );
  if (input.dayLogs.length === 0 && doneActuals.length === 0) {
    return undefined;
  }

  const mondaySet = new Set<string>();
  for (const dl of input.dayLogs) mondaySet.add(mondayOf(dl.date));
  for (const a of doneActuals) mondaySet.add(mondayOf(a.doneAt!));

  const weekMondays = [...mondaySet].sort().slice(-maxWeeks);
  const W = weekMondays.length;
  if (W === 0) return undefined;

  const weekIdxByMonday = new Map(weekMondays.map((m, idx) => [m, idx]));
  const logsByWeek: DayLog[][] = Array.from({ length: W }, () => []);
  const actualsByWeek: SessionActual[][] = Array.from({ length: W }, () => []);

  for (const dl of input.dayLogs) {
    const wi = weekIdxByMonday.get(mondayOf(dl.date));
    if (wi != null) logsByWeek[wi]!.push(dl);
  }
  for (const a of doneActuals) {
    const wi = weekIdxByMonday.get(mondayOf(a.doneAt!));
    if (wi != null) actualsByWeek[wi]!.push(a);
  }

  // Acute weekly load (tonnage / 50 -> AU; 0 on rest / check-in-only weeks).
  const acute: number[] = actualsByWeek.map((weekActuals) => {
    let tonnageKg = 0;
    for (const a of weekActuals) {
      if (a.sets && a.sets.length > 0) {
        tonnageKg += a.sets.reduce((s, set) => s + setTonnage(set), 0);
      } else if (a.done && a.actualKg != null) {
        tonnageKg += a.actualKg * (a.actualReps ?? 1);
      }
    }
    return tonnageKg > 0 ? Math.max(1, Math.round(tonnageKg / 50)) : 0;
  });

  // Wellness + subjective recovery + 6-item trends (only when at least one DayLog exists in window).
  const rawWellness: Array<number | null> = logsByWeek.map((logs) => {
    const scores = logs.map((l) => wellnessScore(l)).filter((v): v is number => v != null && Number.isFinite(v));
    if (scores.length === 0) return null;
    return Math.round(scores.reduce((s, v) => s + v, 0) / scores.length);
  });

  const checkinIdxs = rawWellness
    .map((v, i) => (v != null ? i : -1))
    .filter((i) => i >= 0);

  let wellness: number[] = [];
  let recovery: number[] = [];
  let wellnessItems: Record<string, number[]> | undefined;

  if (checkinIdxs.length > 0) {
    const firstCi = checkinIdxs[0]!;
    const lastCi = checkinIdxs[checkinIdxs.length - 1]!;
    // Carry subjective check-in up to +1 week if recent so a freshly logged workout this week
    // does not immediately erase yesterday's check-in baseline, while stale check-ins (>2 wk) degrade to "none".
    const wellnessEnd = W - 1 - lastCi <= 2 ? W - 1 : lastCi;
    let carry = rawWellness[firstCi]!;
    for (let i = 0; i <= wellnessEnd; i++) {
      if (rawWellness[i] != null) carry = rawWellness[i]!;
      wellness.push(carry);
    }
    recovery = [...wellness];

    wellnessItems = {};
    for (const item of WELLNESS_ITEMS) {
      const rawItem = logsByWeek.slice(0, wellnessEnd + 1).map((logs) => {
        const vals = logs
          .map((l) => l[item.field])
          .filter((v) => Number.isFinite(v));
        if (vals.length === 0) return null;
        return Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10;
      });
      const firstVal = rawItem.find((v) => v != null) ?? 3;
      let itemCarry = firstVal;
      wellnessItems[item.label] = rawItem.map((v) => {
        if (v != null) itemCarry = v;
        return itemCarry;
      });
    }
  }

  // Bodyweight weekly means (optional; omitted if athlete never logged weight).
  const rawWeights: Array<number | null> = logsByWeek.map((logs) => {
    const ws = logs
      .map((l) => l.weight)
      .filter((w): w is number => w != null && Number.isFinite(w) && w > 0);
    if (ws.length === 0) return null;
    return Math.round((ws.reduce((s, w) => s + w, 0) / ws.length) * 10) / 10;
  });
  const lastWeightIdx = rawWeights.reduce<number>((last, v, i) => (v != null ? i : last), -1);
  let bodyweight: number[] | undefined;
  if (lastWeightIdx >= 0) {
    const firstWt = rawWeights.find((v) => v != null)!;
    let wtCarry = firstWt;
    bodyweight = rawWeights.slice(0, lastWeightIdx + 1).map((v) => {
      if (v != null) wtCarry = v;
      return wtCarry;
    });
  }

  return {
    weeks: W,
    acute,
    hrv: [],
    hrvBase: 0,
    rhr: [],
    rhrBase: 0,
    imr: [],
    wellness,
    recovery,
    ...(bodyweight ? { bodyweight } : {}),
    ...(input.weightBand ? { weightBand: input.weightBand } : {}),
    ...(wellnessItems ? { wellnessItems } : {}),
  };
}
