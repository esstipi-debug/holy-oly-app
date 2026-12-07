import {
  MacroHistoryViewSchema,
  PlanSchema,
  PrescriptionRowsSchema,
  SessionActualsSchema,
  SessionRegistrosSchema,
  buildClosedCycleRow,
  macroHistoryView,
  type MacroHistoryRow,
  type SessionActual,
} from "@holy-oly/core";
import { KEYS } from "./keys";
import type { JsonStore } from "./storage";

export const isActiveActual = (a: Pick<SessionActual, "cycleOrdinal">): boolean =>
  (a.cycleOrdinal ?? 0) === 0;

/**
 * Mirrors repo.ts savePlan archival & active-cycle isolation for offline LocalStorage:
 *  - Archives previous cycle into MacroHistory if >= 1 session was completed, stamping
 *    `cycleOrdinal = nextOrdinal` on active SessionActuals (keeping historical tonnage intact).
 *  - Drops untouched cycle draft actuals (`sessionsDone === 0`) without creating a 0/N history row.
 *  - Clears SessionRegistro and coach SessionMark for the new cycle.
 */
export function archiveAndResetLocalCycle(store: JsonStore, athleteId: string, today: string): void {
  const prevPlanParsed = PlanSchema.safeParse(store.getOptional<unknown>(KEYS.plan(athleteId)));
  const allActualsParsed = SessionActualsSchema.safeParse(store.getOptional<unknown>(KEYS.sessionActuals(athleteId)));
  const allActuals = allActualsParsed.success ? allActualsParsed.data : [];

  if (prevPlanParsed.success) {
    const prevPlan = prevPlanParsed.data;
    const presParsed = PrescriptionRowsSchema.safeParse(store.getOptional<unknown>(KEYS.prescription(athleteId)));
    const prevPres = presParsed.success ? presParsed.data : [];
    const regParsed = SessionRegistrosSchema.safeParse(store.getOptional<unknown>(KEYS.sessionRegistros(athleteId)));
    const prevRegs = regParsed.success ? regParsed.data : [];
    const mhParsed = MacroHistoryViewSchema.safeParse(store.getOptional<unknown>(KEYS.macroHistory(athleteId)));
    const prevEntries = mhParsed.success ? mhParsed.data.entries : [];

    const existingRows: MacroHistoryRow[] = prevEntries.map((e) => ({
      macroId: e.macroId,
      ordinal: e.ordinal,
      startDate: e.startDate,
      endDate: e.endDate,
      weeks: e.weeks,
      sessionsDone: e.sessionsDone,
      sessionsTotal: e.sessionsTotal,
      ...(e.rmEnd ? { rmEnd: e.rmEnd } : {}),
    }));
    const nextOrdinal = Math.max(0, ...existingRows.map((r) => r.ordinal)) + 1;
    const activeActuals = allActuals.filter(isActiveActual);

    const closed = buildClosedCycleRow({
      prevPlan,
      prescribedSessions: prevPres.map((p) => ({ week: p.week, sessionIdx: p.sessionIdx })),
      activeActuals,
      registros: prevRegs,
      nextOrdinal,
      today,
    });

    if (closed) {
      store.set(KEYS.macroHistory(athleteId), macroHistoryView([...existingRows, closed]));
      const stamped = allActuals.map((a) => (isActiveActual(a) ? { ...a, cycleOrdinal: nextOrdinal } : a));
      store.set(KEYS.sessionActuals(athleteId), stamped);
    } else {
      store.set(KEYS.sessionActuals(athleteId), allActuals.filter((a) => !isActiveActual(a)));
    }
  }

  store.set(KEYS.sessionRegistros(athleteId), []);
  store.set(KEYS.sessionLog(athleteId), []);
}
