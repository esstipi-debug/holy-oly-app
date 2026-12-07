import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useRepository } from "../../data/RepositoryProvider";
import { MACROCYCLES, rosterStatus, weekOfDate, dateOfWeek, isTaperWeek, defaultStartDate, sessionsPerWeek, coachStreakRisk, effectiveTotalWeeks, availableWeeksToComp, type Atleta, type AthleteDailyView, type Competencia, type Macrocycle, type MonitorSeries, type SessionLog, type Plan } from "@holy-oly/core";
import { ITEM_SHORT } from "./atletas/AtletaMiniCard";
import { ROSTER_META } from "../../data/seeds";
import { localizeMetodo } from "./rosterMetodo";
import { Badge } from "../../ui/Badge";
import { BackButton } from "../../ui/BackButton";
import { SegmentedToggle } from "../../ui/SegmentedToggle";
import { RetryButton } from "../../ui/RetryButton";
import { Loading } from "../../ui/Loading";
import { CompSheet } from "./CompSheet";
import { applyToggle } from "./sessions/sessionLog";
import { weekSignals } from "../../ui/charts/weekSignals";
import { WeekDetailSheet } from "../../ui/charts/WeekDetailSheet";
import { AtletaPreview } from "./AtletaPreview";
import { HomeScreen } from "../atleta/HomeScreen";
import { LocalMeClient } from "../../data/LocalMeClient";
import { API_ENABLED } from "../../data/apiConfig";
import { MonitorTab } from "./drilldown/MonitorTab";
import { PlanTab } from "./drilldown/PlanTab";
import { toTab, type TabKey } from "./drilldown/tabs";

export function Drilldown() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const repo = useRepository();
  // P1: la tab activa vive en `?tab=` (URL-as-state). Se deriva de la URL en cada render — sin estado
  // espejo — y se valida con toTab para que valores desconocidos caigan a Plan sin romper.
  const [params, setParams] = useSearchParams();
  const { t } = useTranslation(["coach", "common", "roster", "macros", "domain"]);
  const tab = toTab(params.get("tab"));
  const setTab = (next: TabKey): void => {
    const p = new URLSearchParams(params);
    p.set("tab", next);
    setParams(p, { replace: true }); // replace: el back vuelve al roster, no cicla tabs
  };
  const [athlete, setAthlete] = useState<Atleta | undefined>();
  const [series, setSeries] = useState<MonitorSeries | undefined>();
  const [daily, setDaily] = useState<AthleteDailyView | undefined>();
  const [comps, setComps] = useState<Competencia[]>([]);
  const [plan, setPlan] = useState<Plan | undefined>();
  const [sessionLog, setSessionLog] = useState<SessionLog>([]);
  const [compOpen, setCompOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  // Reintentar re-dispara el load vía stamp (mantiene la cancelación del effect).
  const [reload, setReload] = useState(0);
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  // P1 demo-only "ver como atleta": swap the coach body for the athlete's own view of THIS athlete.
  const [asAthlete, setAsAthlete] = useState(false);
  // Id-scoped athlete client for the preview — reads the SAME localStorage the coach just wrote,
  // so a freshly edited plan/weight lands when the toggle remounts the athlete view.
  const previewClient = useMemo(() => new LocalMeClient(id), [id]);
  // Identidad estable para los efectos lazy del calendario-mapa (no re-agendar por cada render).
  const loadHeat = useCallback(() => repo.getPlanHeat(id), [repo, id]);
  const loadWeek = useCallback((w: number) => repo.getPrescriptionWeek(id, w), [repo, id]);
  // SP5: tras subir un RM, remontar las secciones que cachean kg derivado (mapa + sesiones).
  const [rmsStamp, setRmsStamp] = useState(0);
  const onRmsChange = useCallback(() => {
    setRmsStamp((s) => s + 1); // primero: las secciones remontadas refetchean su kg pase lo que pase
    // Best-effort: si este refetch falla queda el plan anterior (la próxima carga lo corrige).
    void repo.getPlan(id).then((p) => { if (p) setPlan(p); }, () => {});
  }, [repo, id]);

  useEffect(() => {
    let on = true;
    setLoaded(false); setError(false); setAsAthlete(false); // reset on athlete change (incl. the athlete-view toggle)
    Promise.all([repo.getAthlete(id), repo.getSeries(id), repo.getComps(id), repo.getSessionLog(id), repo.getPlan(id), repo.getDaily(id)])
      .then(([a, s, c, sl, pl, dv]) => {
        if (!on) return;
        setAthlete(a); setSeries(s); setDaily(dv); setComps(c); setSessionLog(sl); setPlan(pl); setLoaded(true);
      })
      .catch(() => { if (on) { setError(true); setLoaded(true); } });
    return () => { on = false; };
  }, [repo, id, reload]);

  // Riesgo predictivo coach-only: racha de bienestar + contexto de carga. HR-1: jamás en superficie atleta.
  // Debe estar ANTES de los early returns para no violar las reglas de hooks (número estable de hooks por render).
  const risk = useMemo(
    () => (daily ? coachStreakRisk(daily.checkins.map((c) => ({ ...c })), series, daily.today) : null),
    [daily, series],
  );

  if (!loaded) return <Loading style={{ padding: 24 }}>{t("common:loading")}</Loading>;
  if (error) {
    return (
      <div role="alert" style={{ padding: 24, color: "var(--wl-text)" }}>
        {t("loadAthleteError")}{" "}
        <RetryButton onClick={() => setReload((r) => r + 1)} fontSize={12} />
      </div>
    );
  }
  if (!athlete) return <div style={{ padding: 24, color: "var(--wl-text)" }}>{t("athleteNotFound")}</div>;

  // El macro asignado se deriva del PLAN (su `macroId` lo escribe savePlan en cada asignación), NO de
  // `athlete.macroId` — esa columna sólo la llena el seed, nunca el write path → un atleta real recién
  // asignado la tiene vacía y el drill-down mostraba "sin macro" pese a tener plan+RM guardados. La app
  // del atleta ya lee `plan.macroId` (PhaseAtletaDetail/PlanDetailSheet); acá unificamos la fuente.
  const macro: Macrocycle | undefined = plan?.macroId ? MACROCYCLES.find((m) => m.id === plan.macroId) : undefined;
  const metodo = ROSTER_META[athlete.id]?.metodo ?? "";
  const cell = rosterStatus(series);
  const estadoLabel = cell === "alert" ? t("common:readiness.alert") : cell === "warn" ? t("common:readiness.warn") : cell === "ok" ? t("common:readiness.ok") : t("common:readiness.none");

  const compWeeks = plan?.startDate
    ? comps.map((c) => c.date).filter((d): d is string => d != null && d >= plan.startDate!).map((d) => availableWeeksToComp(plan.startDate!, d))
    : [];
  const maxWeek = macro ? Math.max(effectiveTotalWeeks(macro, compWeeks), 1) : 16;
  // Effective plan start date: real one once M5 sets it; until then anchor today to the current
  // series week so macro weeks map to real calendar dates (and competitions can be picked by date).
  const today = new Date().toISOString().slice(0, 10);
  // Real plan anchor once assigned (M5); else derive so today maps to the current series week.
  const startDate = plan?.startDate ?? defaultStartDate(today, series?.weeks ?? 1);
  const hoyWeek = weekOfDate(startDate, today, maxWeek);
  async function onAddComp(name: string, date: string): Promise<void> {
    const week = weekOfDate(startDate, date, maxWeek);
    await repo.setComps(id, [...comps, { name, week, date }]);
    setComps(await repo.getComps(id));
  }
  async function onRemoveComp(i: number): Promise<void> {
    await repo.setComps(id, comps.filter((_, idx) => idx !== i));
    setComps(await repo.getComps(id));
  }
  const perWeek = macro ? sessionsPerWeek(macro.frequency) : 0;
  async function onToggleSession(week: number, idx: number): Promise<void> {
    const next = applyToggle(sessionLog, week, idx);
    setSessionLog(next); // optimistic
    try {
      await repo.setSessionLog(id, next);
    } catch {
      setSessionLog(await repo.getSessionLog(id)); // revert to the persisted truth
    }
  }
  const activeComps: Competencia[] = plan?.startDate
    ? comps
        .filter((c) => !c.date || c.date >= plan.startDate!)
        .map((c) => ({
          ...c,
          week: c.date ? Math.min(maxWeek, Math.max(1, availableWeeksToComp(plan.startDate!, c.date))) : c.week,
        }))
    : comps;
  const compLabel = (c: Competencia): string => c.date ?? t("compWeekLabel", { week: c.week });
  const compSummary =
    activeComps.length === 0
      ? t("compSummaryNone")
      : activeComps.length === 1
        ? t("compSummaryOne", { name: activeComps[0]!.name, label: compLabel(activeComps[0]!) })
        : t("compSummaryMany", { count: activeComps.length, list: [...activeComps].sort((a, b) => a.week - b.week).map(compLabel).join(", ") });

  const showMonitor = series != null && (series.acute.some((v) => v > 0) || series.imr.length > 0 || (series.bodyweight?.length ?? 0) > 0);
  const effectiveTab: TabKey = showMonitor ? tab : "plan";

  return (
    <div style={{ padding: "14px 13px 26px", color: "var(--wl-text)", background: "var(--wl-bg)", minHeight: "100vh", maxWidth: 390, margin: "0 auto", position: "relative" }}>
      <BackButton ariaLabel={t("backToAthletes")} onClick={() => navigate("/coach")} style={{ marginBottom: 5 }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div>
          <div style={{ fontFamily: "var(--wl-display)", fontWeight: 800, fontSize: 22, lineHeight: 1 }}>{athlete.nombre}</div>
          <div style={{ fontFamily: "var(--mono)", fontSize: 10.5, color: "var(--wl-muted)", marginTop: 6 }}>
            {localizeMetodo(t, metodo, macro?.id ?? plan?.macroId)}{macro ? ` · ${t("macros:mcDurationWeeks", { count: parseInt(macro.duration, 10) || 12 })}` : ""}
          </div>
        </div>
        {cell === "none"
          ? <span style={{ fontFamily: "var(--mono)", fontSize: 10, color: "var(--wl-muted)", border: "1px solid color-mix(in srgb,var(--wl-text) 16%,transparent)", padding: "3px 8px", borderRadius: 99 }}>{estadoLabel}</span>
          : <Badge tone={cell}>{estadoLabel}</Badge>}
      </div>

      {/* Riesgo predictivo coach-only (HR-1: jamás en superficie atleta). Línea de rationale. */}
      {risk && (
        <div role="status" style={{ marginTop: 10, padding: "8px 12px", borderRadius: 10, background: `color-mix(in srgb, var(--${risk.severity === "alert" ? "alert" : "warn"}) 12%, var(--wl-surface))`, border: `1px solid color-mix(in srgb, var(--${risk.severity === "alert" ? "alert" : "warn"}) 40%, transparent)`, fontFamily: "var(--mono)", fontSize: 10.5, color: "var(--wl-text)", lineHeight: 1.4 }}>
          {t("roster:drillRiskLine", { item: t(`roster:itemShort.${risk.item}`, { defaultValue: ITEM_SHORT[risk.item] ?? risk.item }), days: risk.days })}
          {risk.acwrSustained ? t("roster:drillRiskAcwr") : ""}
          {risk.readinessBand === "red" || risk.readinessBand === "amber" ? t("roster:drillRiskBand", { band: risk.readinessBand }) : ""}
          {risk.loadNote === "sobrecarga" ? t("roster:drillRiskOverloadNote") : "."}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, padding: "10px 12px", borderRadius: 12, background: "var(--wl-surface)", border: "1px solid color-mix(in srgb,var(--wl-text) 8%,transparent)" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "var(--mono)", fontSize: 9, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--wl-muted)" }}>{t("compTarget", { count: activeComps.length })}</div>
          <div style={{ fontFamily: "var(--wl-display)", fontWeight: 700, fontSize: 13, color: "var(--wl-text)", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{compSummary}</div>
        </div>
        <button type="button" onClick={() => setCompOpen(true)}
          style={{ flex: "0 0 auto", padding: "7px 14px", borderRadius: 10, border: 0, background: "var(--wl-accent)", color: "var(--wl-on-accent, var(--wl-bg))", fontFamily: "var(--wl-display)", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>{t("assign")}</button>
      </div>

      {!API_ENABLED && (
        <SegmentedToggle
          ariaLabel={t("viewAs")}
          options={[["coach", t("viewAsCoach")], ["atleta", t("viewAsAthlete")]] as const}
          value={asAthlete ? "atleta" : "coach"}
          onChange={(v) => setAsAthlete(v === "atleta")}
          size="lg"
          style={{ marginTop: 12 }}
        />
      )}

      {asAthlete ? (
        <div style={{ marginTop: 14 }}>
          {/* Full athlete Home (greeting · estado · constancia · camino), then the money-shot
              prescription with discs. Session preview delegates to repo.getPrescriptionWeek. */}
          <HomeScreen client={previewClient} variant="tap" preview />
          <AtletaPreview athleteId={id} week={hoyWeek} sexo={athlete.sexo} client={{ getMeSessions: loadWeek }} />
        </div>
      ) : (
        <>
          {/* Tira de tabs sticky: SÓLO si Monitor tiene datos (series). Sin series → Plan directo, sin
              un tab strip con una tab que no puede poblarse. zIndex 10 < BottomNav (20). */}
          {showMonitor && (
            <div style={{ position: "sticky", top: API_ENABLED ? 0 : 40, zIndex: 10, margin: "12px -13px 0", padding: "8px 13px", background: "var(--wl-bg)", borderBottom: "1px solid color-mix(in srgb,var(--wl-text) 8%,transparent)" }}>
              <SegmentedToggle ariaLabel={t("athleteSection")} options={[["plan", t("tabPlan")], ["monitor", t("tabMonitor")]] as const} value={effectiveTab} onChange={setTab} size="lg" />
            </div>
          )}

          <div className="wl-viewfade" style={{ marginTop: 14 }}>
            {effectiveTab === "monitor" && (
              <MonitorTab series={series} macro={macro} onPointClick={setSelectedWeek} />
            )}
            {effectiveTab === "plan" && (
              <PlanTab
                athleteId={id}
                macro={macro}
                plan={plan}
                maxWeek={maxWeek}
                startDate={startDate}
                hoyWeek={hoyWeek}
                perWeek={perWeek}
                comps={activeComps}
                sessionLog={sessionLog}
                today={today}
                sexo={athlete.sexo}
                loadHeat={loadHeat}
                loadWeek={loadWeek}
                onRmsChange={onRmsChange}
                rmsStamp={rmsStamp}
              />
            )}
          </div>
        </>
      )}

      {/* Palmarés/medallas DESACTIVADAS por el owner (2026-06-12). Medal.tsx + MedalSheet.tsx y la
          capa de datos (getMedals/addMedal, seeds) quedan vivas para reactivar. */}

      {/* Overlays cross-cutting: el WeekDetailSheet se abre desde Monitor (tap en un chart); el
          calendario de Plan usa su propio desglose in-place. Viven en el shell, fuera del switch. */}
      <CompSheet open={compOpen} onClose={() => setCompOpen(false)} comps={comps} startDate={startDate} totalWeeks={maxWeek} onAdd={onAddComp} onRemove={onRemoveComp} />
      {selectedWeek != null && (
        <WeekDetailSheet
          open
          onClose={() => setSelectedWeek(null)}
          week={selectedWeek}
          dateISO={dateOfWeek(startDate, selectedWeek)}
          isTaper={isTaperWeek(selectedWeek, activeComps)}
          signals={weekSignals(series, macro, selectedWeek)}
          perWeek={perWeek}
          marks={sessionLog}
          onToggle={(w, i) => void onToggleSession(w, i)}
        />
      )}
    </div>
  );
}
