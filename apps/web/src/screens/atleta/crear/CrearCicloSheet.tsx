import { useState, type CSSProperties } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { Macrocycle } from "@holy-oly/core";
import { MACROCYCLES, availableWeeksToComp, mondayOf, sessionsPerWeek } from "@holy-oly/core";
import { BottomSheet } from "../../../ui/BottomSheet";
import { SegmentedToggle } from "../../../ui/SegmentedToggle";
import { meClient as defaultClient, type MeClient } from "../../../data/meClient";

/**
 * Self-coach (atleta autoentrenado): el atleta arma su PROPIO ciclo sin coach. Elige escuela +
 * fecha (competencia o inicio) + sus 4 RMs; al confirmar, `meClient.createMyPlan` instancia el plan
 * y Hoy se enciende solo. Es superficie de INPUT de RM: jamás re-muestra el RM como lectura.
 * Espejo del `AssignSheet` del coach, pero sin selector de atleta (el atleta es "yo").
 */

const label: CSSProperties = {
  fontFamily: "var(--mono)", fontSize: 10, letterSpacing: ".1em", textTransform: "uppercase",
  color: "var(--wl-muted)", marginTop: 14, display: "block",
};
const input: CSSProperties = {
  width: "100%", boxSizing: "border-box", marginTop: 6, padding: "10px 12px", borderRadius: 10,
  border: "1px solid color-mix(in srgb,var(--wl-text) 16%,transparent)", background: "var(--wl-surface)",
  color: "var(--wl-text)", fontFamily: "var(--wl-display)", fontSize: 15,
};
const strong: CSSProperties = { color: "var(--wl-text)", fontWeight: 700 };

const RM_FIELDS = [
  { key: "arranque", keyName: "crearRmArranque" },
  { key: "envion", keyName: "crearRmEnvion" },
  { key: "sentadilla", keyName: "crearRmSentadilla" },
  { key: "frente", keyName: "crearRmFrente" },
] as const;
type RmKey = (typeof RM_FIELDS)[number]["key"];
type RmDraft = Record<RmKey, string>;
const EMPTY_RMS: RmDraft = { arranque: "", envion: "", sentadilla: "", frente: "" };
const validKg = (s: string): boolean => { const n = Number(s); return Number.isFinite(n) && n > 0 && n <= 500; };
const todayISO = (): string => new Date().toISOString().slice(0, 10);

// Catálogo agrupado por escuela (estático — MACROCYCLES es data de compile-time).
const BY_FAMILY: Array<[string, Macrocycle[]]> = (() => {
  const m = new Map<string, Macrocycle[]>();
  for (const mc of MACROCYCLES) { const a = m.get(mc.family) ?? []; a.push(mc); m.set(mc.family, a); }
  return [...m.entries()];
})();

export function CrearCicloSheet({
  open, onClose, onCreated, client = defaultClient, today = todayISO(),
}: {
  open: boolean;
  onClose: () => void;
  /** Tras crear el plan: el caller re-fetchea (getMePlan) para encender Hoy. */
  onCreated: () => void | Promise<void>;
  /** Inyectable para el preview del coach / tests; default = cliente del módulo. */
  client?: MeClient;
  /** Inyectable para tests deterministas; default = hoy real. */
  today?: string;
}) {
  const { t } = useTranslation(["atleta", "domain", "macros", "common"]);
  const [macroId, setMacroId] = useState<string | null>(null);
  const [mode, setMode] = useState<"competencia" | "inicio">("competencia");
  const [startDate, setStartDate] = useState(today);
  const [compName, setCompName] = useState("");
  const [compDate, setCompDate] = useState("");
  const [rms, setRms] = useState<RmDraft>(EMPTY_RMS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startMonday = mondayOf(today);
  const compPast = compDate !== "" && compDate < today;
  const availWeeks = mode === "competencia" && compDate !== "" && !compPast ? availableWeeksToComp(startMonday, compDate) : 0;
  const rmsValid = RM_FIELDS.every((f) => validKg(rms[f.key]));
  const compReady = compName.trim().length > 0 && compDate !== "" && !compPast;
  const canSubmit = macroId != null && rmsValid && !busy && (mode === "inicio" || compReady);

  async function submit(): Promise<void> {
    if (!macroId || !rmsValid || (mode === "competencia" && !compReady)) return;
    setError(null);
    setBusy(true);
    try {
      await client.createMyPlan({
        macroId,
        rms: { arranque: Number(rms.arranque), envion: Number(rms.envion), sentadilla: Number(rms.sentadilla), frente: Number(rms.frente) },
        ...(mode === "competencia" ? { comp: { name: compName.trim(), date: compDate } } : { startDate }),
      });
      setRms(EMPTY_RMS); // RM input-only: no dejar el RM tipeado a la vista tras crear.
      await onCreated();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("crearError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} ariaLabel={t("crearTitle")}>
      <div style={{ fontFamily: "var(--wl-display)", fontWeight: 800, fontSize: 18, color: "var(--wl-text)" }}>{t("crearTitle")}</div>
      <p style={{ fontFamily: "var(--mono)", fontSize: 11, color: "var(--wl-muted)", margin: "6px 0 0", lineHeight: 1.5 }}>
        {t("crearSub")}
      </p>

      <label style={label}>{t("crearSchool")}</label>
      <div role="radiogroup" aria-label={t("crearSchool")} style={{ marginTop: 6, maxHeight: 260, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
        {BY_FAMILY.map(([family, macros]) => (
          <div key={family}>
            <div style={{ fontFamily: "var(--mono)", fontSize: 9, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--wl-muted)", margin: "2px 0 4px" }}>{t(`domain:school.${family}.name`)}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {macros.map((m) => {
                const on = m.id === macroId;
                const mName = t(`domain:macro.${m.id}.name`);
                const weeks = m.phaseProfile[m.phaseProfile.length - 1]?.weeks[1] ?? (parseInt(m.duration, 10) || 12);
                const freqDays = sessionsPerWeek(m.frequency);
                return (
                  <button key={m.id} type="button" role="radio" aria-checked={on} aria-label={mName} onClick={() => setMacroId(m.id)}
                    style={{
                      textAlign: "left", padding: "10px 12px", borderRadius: 10, cursor: "pointer",
                      color: "var(--wl-text)", background: on ? "color-mix(in srgb,var(--wl-accent) 14%,transparent)" : "transparent",
                      borderLeft: `3px solid ${m.color}`,
                      border: `1px solid ${on ? "var(--wl-accent)" : "color-mix(in srgb,var(--wl-text) 14%,transparent)"}`,
                      borderLeftWidth: 3, borderLeftColor: m.color,
                    }}>
                    <div style={{ fontFamily: "var(--wl-display)", fontWeight: 700, fontSize: 14 }}>{mName}</div>
                    <div style={{ fontFamily: "var(--mono)", fontSize: 10, color: "var(--wl-muted)", marginTop: 2 }}>
                      {t("macros:mcFreqDays", { count: freqDays })} · {t("macros:mcDurationWeeks", { count: weeks })}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <label style={label}>{t("crearAnchorBy")}</label>
      <SegmentedToggle
        ariaLabel={t("crearAnchorBy")}
        options={[["competencia", t("crearModeComp")], ["inicio", t("crearModeStart")]] as const}
        value={mode}
        onChange={setMode}
        size="sm"
        style={{ marginTop: 6 }}
      />

      {mode === "competencia" ? (
        <>
          <label style={label} htmlFor="crear-comp-name">{t("crearCompLabel")}</label>
          <input id="crear-comp-name" aria-label={t("crearCompNameAria")} placeholder={t("crearCompPlaceholder")}
            style={input} value={compName} onChange={(e) => setCompName(e.target.value)} />
          <label style={label} htmlFor="crear-comp-date">{t("crearCompDateLabel")}</label>
          <input id="crear-comp-date" type="date" aria-label={t("crearCompDateLabel")} style={input}
            value={compDate} onChange={(e) => setCompDate(e.target.value)} />
          {compDate !== "" && (
            <div role="status" style={{
              marginTop: 10, padding: "9px 11px", borderRadius: 10, background: "var(--wl-surface)",
              border: "1px solid color-mix(in srgb,var(--wl-text) 10%,transparent)",
              fontFamily: "var(--mono)", fontSize: 10.5, lineHeight: 1.6,
              color: compPast ? "var(--wl-danger)" : "var(--wl-muted)",
            }}>
              {compPast ? t("crearDatePast") : (
                <Trans
                  t={t}
                  i18nKey="crearSchedulePreview"
                  values={{ startMonday, weeks: availWeeks }}
                  components={{ b: <b style={strong} /> }}
                />
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <label style={label} htmlFor="crear-start-date">{t("crearStartDateLabel")}</label>
          <input id="crear-start-date" type="date" aria-label={t("crearStartDateLabel")} style={input} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </>
      )}

      <label style={label}>{t("crearRmsLabel")}</label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 6 }}>
        {RM_FIELDS.map((f) => {
          const fLabel = t(f.keyName);
          return (
            <div key={f.key}>
              <div style={{ fontFamily: "var(--mono)", fontSize: 9, color: "var(--wl-muted)", marginBottom: 3 }}>{fLabel}</div>
              <input type="number" inputMode="numeric" aria-label={fLabel} style={{ ...input, marginTop: 0 }}
                value={rms[f.key]} onChange={(e) => setRms((r) => ({ ...r, [f.key]: e.target.value }))} />
            </div>
          );
        })}
      </div>

      <p style={{ fontFamily: "var(--mono)", fontSize: 10, color: "var(--wl-muted)", margin: "12px 0 0", lineHeight: 1.6 }}>
        {t("crearDisclaimer")}
      </p>

      {error && <div role="alert" style={{ marginTop: 10, color: "var(--wl-danger)", fontFamily: "var(--mono)", fontSize: 11 }}>{error}</div>}

      <button type="button" disabled={!canSubmit} onClick={() => void submit()}
        style={{ width: "100%", marginTop: 16, padding: 13, borderRadius: 12, border: 0, cursor: canSubmit ? "pointer" : "default",
          background: "var(--wl-accent)", color: "var(--wl-on-accent, var(--wl-bg))", fontFamily: "var(--wl-display)", fontWeight: 800, fontSize: 15, opacity: canSubmit ? 1 : 0.45 }}>
        {busy ? t("crearCreating") : t("crearSubmit")}
      </button>
      <button type="button" onClick={onClose}
        style={{ width: "100%", marginTop: 8, padding: 10, border: 0, background: "transparent", color: "var(--wl-muted)", fontFamily: "var(--mono)", fontSize: 12, cursor: "pointer" }}>
        {t("common:cancel")}
      </button>
    </BottomSheet>
  );
}
