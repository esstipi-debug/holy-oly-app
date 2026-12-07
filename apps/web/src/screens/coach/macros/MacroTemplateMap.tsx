import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Macrocycle } from "@holy-oly/core";
import { ALL_RECIPES, instantiatePrescription, planHeat, phaseForWeek, programmableName, dayLayoutFor, sessionsByDay } from "@holy-oly/core";
import { PlanHeatMap, HeatLegend, type HeatMapPos } from "../../../ui/charts/PlanHeatMap";
import { PlanDayDetail, type DayDetailExercise } from "../../../ui/charts/PlanDayDetail";
import { phaseColor } from "../../../ui/charts/phasePalette";
import { useMovementName } from "../../../i18n/useMovementName";

const EMPTY_COMPS: ReadonlyMap<number, { name: string; day?: number }> = new Map();

/**
 * «Adentro del plan»: el mapa de intensidad de la RECETA del macro, sin atleta — sólo %s y
 * volumen (los kg nacen recién al asignar, derivados de los RMs). Tap a un día → la sesión
 * con sus ejercicios. La misma pieza visual del calendario del atleta/coach (PlanHeatMap).
 */
export function MacroTemplateMap({ macro }: { macro: Macrocycle }) {
  const { t } = useTranslation(["macros", "domain"]);
  const mvName = useMovementName();
  const totalWeeks = macro.phaseProfile[macro.phaseProfile.length - 1]?.weeks[1] ?? 0;
  const rows = useMemo(() => instantiatePrescription(ALL_RECIPES, macro, totalWeeks), [macro, totalWeeks]);
  const heat = useMemo(() => {
    if (rows.length === 0) return null;
    const layoutCache = new Map<number, ReturnType<typeof dayLayoutFor>>();
    const withDay = rows.map((r) => {
      if (!layoutCache.has(r.week)) layoutCache.set(r.week, dayLayoutFor(macro, r.week));
      const day = layoutCache.get(r.week)?.[r.sessionIdx]?.day;
      return day != null ? { ...r, day } : r;
    });
    return planHeat(withDay, totalWeeks);
  }, [macro, rows, totalWeeks]);
  const [sel, setSel] = useState<HeatMapPos | null>(null);
  // Identidades estables → el memo de PlanHeatMap sólo re-renderiza la grilla con cambios reales.
  // (Antes del early-return: las reglas de hooks exigen el mismo orden en cada render.)
  const phaseIdx = useCallback((w: number): number => {
    const p = phaseForWeek(macro, w);
    return p ? macro.phaseProfile.indexOf(p) : 0;
  }, [macro]);
  const selectDay = useCallback((w: number, d: number) => setSel({ week: w, day: d }), []);

  if (heat === null) {
    return (
      <p style={{ fontFamily: "var(--mono)", fontSize: 11, lineHeight: 1.6, color: "var(--wl-muted)", margin: 0 }}>
        {t("mtmEmpty")}
      </p>
    );
  }

  const selPhase = sel ? phaseForWeek(macro, sel.week) : null;
  const selCell = sel ? (heat[sel.week - 1]?.days[sel.day] ?? null) : null;
  const selLayout = sel ? dayLayoutFor(macro, sel.week) : null;
  const selDayGroup = (() => {
    if (!sel) return undefined;
    const byIdx = new Map<number, typeof rows>();
    for (const r of rows) {
      if (r.week !== sel.week) continue;
      const list = byIdx.get(r.sessionIdx);
      if (list) list.push(r);
      else byIdx.set(r.sessionIdx, [r]);
    }
    const grouped = [...byIdx.entries()].map(([sessionIdx, sRows]) => ({
      sessionIdx,
      ...(selLayout?.[sessionIdx]?.day != null ? { day: selLayout[sessionIdx]!.day } : {}),
      ...(selLayout?.[sessionIdx]?.turno ? { turno: selLayout[sessionIdx]!.turno } : {}),
      exercises: [...sRows].sort((a, b) => a.order - b.order),
    }));
    return sessionsByDay(grouped).find((g) => g.day === sel.day + 1);
  })();
  const exercises: DayDetailExercise[] = selDayGroup
    ? selDayGroup.sesiones.flatMap(({ session }) =>
        session.exercises.map((r) => ({
          name: mvName(r.movementId, programmableName(r.movementId)), // variante o complejo (con su notación)
          sets: r.sets, reps: r.reps,
          ...(r.pct != null ? { pct: r.pct } : {}),
        })),
      )
    : [];
  const firstSessionIdx = selDayGroup?.sesiones[0]?.session.sessionIdx ?? sel?.day ?? 0;

  return (
    <div>
      <HeatLegend />
      <div style={{ marginTop: 8 }}>
        <PlanHeatMap heat={heat} hoy={null} selected={sel} comps={EMPTY_COMPS} orientation="horizontal"
          onSelectDay={selectDay} phaseIndexFor={phaseIdx} />
      </div>
      {sel && selPhase && (selCell === null ? (
        <PlanDayDetail title={t("mtmDayTitle", { week: sel.week, day: sel.day + 1 })} phaseName={t(`domain:macro.${macro.id}.phase.${selPhase.key}.name`)}
          phaseTint={phaseColor(phaseIdx(sel.week))} focus={t(`domain:macro.${macro.id}.phase.${selPhase.key}.focus`)} isRest exercises={[]} barKg={20} />
      ) : (
        <PlanDayDetail title={t("mtmSessionTitle", { week: sel.week, session: firstSessionIdx + 1 })}
          sub={`${t("mtmLifts", { count: selCell.lifts })}${selCell.topPct != null ? ` · ${t("mtmTop", { pct: selCell.topPct })}` : ""}`}
          phaseName={t(`domain:macro.${macro.id}.phase.${selPhase.key}.name`)} phaseTint={phaseColor(phaseIdx(sel.week))} focus={t(`domain:macro.${macro.id}.phase.${selPhase.key}.focus`)}
          exercises={exercises} barKg={20} />
      ))}
      <div style={{ marginTop: 6, fontFamily: "var(--mono)", fontSize: 9.5, color: "var(--wl-muted)" }}>
        {sel === null ? t("mtmTapDay") : t("kgOnAssign")}
      </div>
    </div>
  );
}
