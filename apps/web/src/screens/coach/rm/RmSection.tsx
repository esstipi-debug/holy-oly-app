import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMovementName } from "../../../i18n/useMovementName";
import type { Plan, PrCandidate, RmLift, RmUpdate } from "@holy-oly/core";
import { RM_LIFTS, rmVigencia } from "@holy-oly/core";
import { useRepository } from "../../../data/RepositoryProvider";
import { isoDateLabel } from "../../../ui/charts/planDates";
import { useLocale } from "../../../i18n/useLocale";
import { useRmLabels, RmEditSheet, type RmSheetMode } from "./RmEditSheet";
import { RetryButton } from "../../../ui/RetryButton";
import { Loading } from "../../../ui/Loading";

const STALE_WEEKS = 12; // hint sutil, sin umbral duro (el spec manda mostrar la edad siempre)

/** Sección "RMs" del drill-down del coach (SP5). Carga sus propios datos (candidatos + historial)
 *  con error honesto + retry, como PlanMapSection. El atleta JAMÁS ve esta superficie. */
export function RmSection({ athleteId, plan, today, onRmsChange }: {
  athleteId: string;
  plan: Plan;
  today: string;
  onRmsChange: () => void;
}) {
  const repo = useRepository();
  const { t } = useTranslation("coach");
  const { lang } = useLocale();
  const movName = useMovementName();
  const RM_LABELS = useRmLabels();
  const staleHint = t("rmStaleHint", { weeks: STALE_WEEKS });
  const [candidates, setCandidates] = useState<PrCandidate[]>([]);
  const [history, setHistory] = useState<RmUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [sheet, setSheet] = useState<RmSheetMode | null>(null);

  // Guard de unmount (StrictMode-safe: el efecto re-arma el flag en cada mount).
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const load = useCallback(async () => {
    try {
      const [c, h] = await Promise.all([repo.getPrCandidates(athleteId), repo.getRmHistory(athleteId)]);
      if (!mountedRef.current) return;
      setCandidates(c);
      setHistory(h);
      setError(false);
    } catch {
      if (mountedRef.current) setError(true);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [repo, athleteId]);
  useEffect(() => { void load(); }, [load]);

  // Ante error de carga NO computar el fallback a startDate: la vigencia mostraría una fecha
  // que no sabemos vigente (el RM pudo cambiar ayer). Error → "—" honesto + banner al lado.
  const vig = useMemo(
    () => (error ? null : rmVigencia(history, plan.startDate, today)),
    [error, history, plan.startDate, today],
  );
  const vigLabel = (l: RmLift): string => {
    const w = vig?.[l].weeksAgo;
    if (w == null) return "—";
    return w === 0 ? t("rmFixedThisWeek") : t("rmFixedWeeksAgo", { weeks: w });
  };

  const save = useCallback(async (updates: { lift: RmLift; kg: number }[], reason: "manual" | "pr"): Promise<void> => {
    await repo.updateRms(athleteId, updates, reason); // throw → el sheet muestra su error y queda abierto
    if (!mountedRef.current) return;
    await load(); // sus errores los maneja load (banner + vigencia "—"); el RM ya quedó guardado
    if (mountedRef.current) onRmsChange();
  }, [repo, athleteId, load, onRmsChange]);

  return (
    <section aria-label={t("rmBaseTitle")} style={{ marginTop: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <div style={{ fontFamily: "var(--wl-display)", fontWeight: 700, fontSize: 13.5 }}>{t("rmBaseTitle")}</div>
        <button type="button" aria-label={t("rmEditRms")} onClick={() => setSheet({ kind: "manual" })}
          style={{ padding: "6px 14px", borderRadius: 10, border: "1px solid color-mix(in srgb,var(--wl-accent) 50%,transparent)", background: "color-mix(in srgb,var(--wl-accent) 12%,transparent)", color: "var(--wl-text)", fontFamily: "var(--wl-display)", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
          {t("editShort")}
        </button>
      </div>
      {error && (
        <div role="alert" style={{ fontFamily: "var(--mono)", fontSize: 10.5, color: "var(--wl-danger)", marginTop: 8 }}>
          {t("rmLoadError")}{" "}
          <RetryButton onClick={() => void load()} fontSize={10.5} />
        </div>
      )}
      {loading ? (
        <Loading style={{ fontFamily: "var(--mono)", fontSize: 10.5, marginTop: 8 }}>{t("rmLoading")}</Loading>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
            {RM_LIFTS.map((l) => {
              const stale = (vig?.[l].weeksAgo ?? 0) >= STALE_WEEKS;
              return (
                <div key={l} style={{ padding: "10px 12px", borderRadius: 12, background: "var(--wl-surface)", border: "1px solid color-mix(in srgb,var(--wl-text) 8%,transparent)" }}>
                  <div style={{ fontFamily: "var(--mono)", fontSize: 9, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--wl-muted)" }}>{RM_LABELS[l]}</div>
                  <div style={{ fontFamily: "var(--wl-display)", fontWeight: 800, fontSize: 18, marginTop: 2 }}>{plan.rms[l]} kg</div>
                  <div title={stale ? staleHint : undefined}
                    style={{ fontFamily: "var(--mono)", fontSize: 9.5, marginTop: 2, color: stale ? "var(--warn)" : "var(--wl-muted)" }}>
                    {vigLabel(l)}{stale ? ` · ${t("rmRetest")}` : ""}
                  </div>
                </div>
              );
            })}
          </div>
          {candidates.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontFamily: "var(--wl-display)", fontWeight: 700, fontSize: 12.5 }}>{t("rmPrPending")}</div>
              {/* key por lift: prCandidates garantiza ≤1 candidato por lift (invariante de core). */}
              {candidates.map((c) => (
                <div key={c.lift} style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, padding: "10px 12px", borderRadius: 12, background: "color-mix(in srgb,var(--wl-accent) 8%,var(--wl-surface))", border: "1px solid color-mix(in srgb,var(--wl-accent) 35%,transparent)" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: "var(--wl-display)", fontWeight: 700, fontSize: 12.5 }}>{movName(c.movementId, c.movementName)}</div>
                    <div style={{ fontFamily: "var(--mono)", fontSize: 10, color: "var(--wl-muted)", marginTop: 2 }}>
                      {t("rmLifted", { kg: c.kg, when: c.doneAt ? isoDateLabel(c.doneAt, lang) : t("compWeekLabel", { week: c.week }) })}
                    </div>
                  </div>
                  <button type="button" aria-label={t("rmConfirmPrAria", { lift: RM_LABELS[c.lift] })} onClick={() => setSheet({ kind: "pr", candidate: c })}
                    style={{ flex: "0 0 auto", minHeight: 40, padding: "0 12px", borderRadius: 10, border: 0, background: "var(--wl-accent)", color: "var(--wl-bg)", fontFamily: "var(--wl-display)", fontWeight: 700, fontSize: 11.5, cursor: "pointer" }}>
                    {t("rmConfirmRaise")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {sheet != null && (
        <RmEditSheet open mode={sheet} rms={plan.rms} onClose={() => setSheet(null)} onSave={save} />
      )}
    </section>
  );
}
