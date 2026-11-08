/**
 * Mi Progreso (rediseño) — derivación PURA del "hero" de cada señal (valor grande + delta vs tu
 * normal + mini-stats + read-line) desde `MonitorSeries`. Sin JSX: la copy estática (name/sub/explain)
 * y el chart viven en la capa React; acá solo va la matemática, blindada contra NaN/Infinity.
 *
 * Guards (del audit de conectividad 2026-06-14): no existen pctVs/mean/std en core → se crean acá
 * con la disciplina de `recoveryScore`/`weekSignals.fin()`: base<=0 o no-finito → SIN delta (nunca
 * "Infinity%"); <2 muestras → sin delta ni banda; weeks<4 → no afirmar "4 sem"; max de [] → undefined;
 * opcionales (bodyweight) con `?.`. NUNCA se toca `series.rpe` (intocable: el atleta no ve RPE).
 */
import type { TFunction } from "i18next";
import { chronic, type MonitorSeries, type CellState } from "@holy-oly/core";
import i18n from "../../../i18n";

/** Copy comes from the `atleta` catalog (`sd*` keys). `t` defaults to the global i18n instance so the
 *  pure derivations stay callable without React; components pass their own `t` to re-render on a
 *  language change. */
const globalT = (): TFunction => i18n.t.bind(i18n) as TFunction;

export type SignalKey = "carga" | "recuperacion" | "bienestar" | "peso";
export type DeltaDir = "up" | "down" | "flat";

export interface SignalDelta {
  dir: DeltaDir;
  text: string;        // "+8%", "En banda", "—"
  note: string;        // "vs tu tendencia"
  state: CellState;    // colorea el chip
}
export interface SignalStat {
  label: string;
  value: string;       // "72 ms", "—"
  sub?: string;        // "+4% vs normal"
  state?: CellState;
}
export interface SignalDisplay {
  big: string;         // valor grande del hero, o "—"
  unit: string;
  delta: SignalDelta | null;
  stats: SignalStat[];
  read: string;        // caption derivada, honesta (no narrativa inventada)
}

/* ── helpers numéricos guardados ── */
const isNum = (v: number | undefined): v is number => v != null && Number.isFinite(v);

function lastFin(arr: readonly number[] | undefined): number | undefined {
  if (!arr || arr.length === 0) return undefined;
  const v = arr[arr.length - 1];
  return isNum(v) ? v : undefined;
}
function maxFin(arr: readonly number[] | undefined): number | undefined {
  const v = (arr ?? []).filter(isNum);
  return v.length ? Math.max(...v) : undefined;
}
function mean(arr: readonly number[] | undefined): number | undefined {
  const v = (arr ?? []).filter(isNum);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
}
/** Desvío estándar — `undefined` con <2 muestras (sin banda, no una de ancho 0). */
function std(arr: readonly number[] | undefined): number | undefined {
  const v = (arr ?? []).filter(isNum);
  if (v.length < 2) return undefined;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
}
/** % de `value` vs `base`. base<=0 o no-finito → undefined (jamás Infinity%/NaN%). */
function pctVs(value: number | undefined, base: number | undefined): number | undefined {
  if (!isNum(value) || !isNum(base) || base <= 0) return undefined;
  return ((value - base) / base) * 100;
}
const pct = (n: number): string => `${n >= 0 ? "+" : ""}${Math.round(n)}%`;
const dirOf = (n: number | undefined): DeltaDir => (n == null ? "flat" : n > 0 ? "up" : n < 0 ? "down" : "flat");

/* ── CARGA: carga aguda semanal vs tu tendencia (chronic, media móvil 4 sem) ── */
export function cargaDisplay(s: MonitorSeries, t: TFunction = globalT()): SignalDisplay {
  const ult = lastFin(s.acute);
  const trend = lastFin(chronic(s.acute));
  const peak = maxFin(s.acute);
  // delta sólo con ≥2 semanas (necesita una tendencia real para comparar).
  const d = s.weeks >= 2 ? pctVs(ult, trend) : undefined;
  const trendLabel = s.weeks >= 4 ? t("atleta:sdTrend4w") : t("atleta:sdYourTrend");
  return {
    big: isNum(ult) ? String(Math.round(ult)) : "—",
    unit: "AU",
    delta: d == null ? null : { dir: dirOf(d), text: pct(d), note: t("atleta:sdVsTrend"), state: "none" },
    stats: [
      { label: t("atleta:sdLast"), value: isNum(ult) ? `${Math.round(ult)} AU` : "—" },
      { label: trendLabel, value: isNum(trend) ? `${Math.round(trend)} AU` : "—" },
      { label: t("atleta:sdYourPeak"), value: isNum(peak) ? `${Math.round(peak)} AU` : "—" },
    ],
    read:
      d == null
        ? t("atleta:sdCargaReadFirst")
        : d >= 12
          ? t("atleta:sdCargaReadHigh")
          : d <= -12
            ? t("atleta:sdCargaReadLow")
            : t("atleta:sdCargaReadFlat"),
  };
}

/* ── RECUPERACIÓN: HRV (hero) + FC reposo vs tu normal (bases almacenadas) ── */
export function recuperacionDisplay(s: MonitorSeries, t: TFunction = globalT()): SignalDisplay {
  const hrv = lastFin(s.hrv);
  const rhr = lastFin(s.rhr);
  const dHrv = pctVs(hrv, s.hrvBase);
  const dRhr = pctVs(rhr, s.rhrBase);
  const okHrv = isNum(hrv) && hrv >= s.hrvBase - 5;
  const okRhr = isNum(rhr) && rhr <= s.rhrBase + 3;
  const state: CellState = !isNum(hrv) || !isNum(rhr) ? "none" : okHrv && okRhr ? "ok" : "warn";
  return {
    big: isNum(hrv) ? String(Math.round(hrv)) : "—",
    unit: "ms",
    delta:
      dHrv == null ? null : { dir: dirOf(dHrv), text: pct(dHrv), note: t("atleta:sdHrvVsNormal"), state },
    stats: [
      { label: "HRV", value: isNum(hrv) ? `${Math.round(hrv)} ms` : "—", sub: dHrv == null ? undefined : t("atleta:sdPctVsNormal", { pct: pct(dHrv) }), state: isNum(hrv) ? (okHrv ? "ok" : "warn") : "none" },
      { label: t("atleta:sdRestHr"), value: isNum(rhr) ? t("atleta:sdBpm", { n: Math.round(rhr) }) : "—", sub: dRhr == null ? undefined : t("atleta:sdPctVsNormal", { pct: pct(dRhr) }), state: isNum(rhr) ? (okRhr ? "ok" : "warn") : "none" },
      { label: t("atleta:sdStatus"), value: state === "none" ? "—" : state === "ok" ? t("atleta:sdInYourBand") : t("atleta:sdWatch"), state },
    ],
    read:
      state === "none"
        ? t("atleta:sdRecReadNone")
        : state === "ok"
          ? t("atleta:sdRecReadOk")
          : t("atleta:sdRecReadWatch"),
  };
}

/* ── BIENESTAR: score 0–100 (hero) vs tu normal (media de la serie) ── */
export function bienestarDisplay(s: MonitorSeries, t: TFunction = globalT()): SignalDisplay {
  const score = lastFin(s.wellness);
  const m = mean(s.wellness);
  const sd = std(s.wellness);
  const peak = maxFin(s.wellness);
  // delta = diferencia absoluta vs tu normal, sólo con ≥2 semanas.
  const diff = s.weeks >= 2 && isNum(score) && isNum(m) ? score - m : undefined;
  const dState: CellState = !isNum(score) || !isNum(m) || sd == null ? "none" : score >= m - sd ? "ok" : score >= m - 2 * sd ? "warn" : "alert";
  const normalStat = isNum(m)
    ? sd != null
      ? `${Math.round(m)} ± ${Math.round(sd)}`
      : String(Math.round(m))
    : "—";
  return {
    big: isNum(score) ? String(Math.round(score)) : "—",
    unit: "/100",
    delta:
      diff == null
        ? null
        : { dir: dirOf(diff), text: `${diff >= 0 ? "+" : ""}${Math.round(diff)}`, note: t("atleta:sdVsYourNormal"), state: diff >= 0 ? "ok" : "warn" },
    stats: [
      { label: "Score", value: isNum(score) ? `${Math.round(score)}/100` : "—", state: dState },
      { label: t("atleta:sdYourNormal"), value: normalStat },
      { label: t("atleta:sdPhasePeak"), value: isNum(peak) ? `${Math.round(peak)}/100` : "—" },
    ],
    read:
      diff == null
        ? t("atleta:sdWbReadFirst")
        : diff >= 0
          ? t("atleta:sdWbReadAbove")
          : t("atleta:sdWbReadBelow"),
  };
}

/* ── PESO: peso corporal (hero) vs la banda de tu categoría. null sin bodyweight (slide ausente) ── */
export function pesoDisplay(s: MonitorSeries, t: TFunction = globalT()): SignalDisplay | null {
  const wt = lastFin(s.bodyweight);
  if (!isNum(wt)) return null; // sin peso → no hay slide Peso (igual que el gate hasWeight de hoy)
  const band = s.weightBand;
  const hasBand = band != null && isNum(band[0]) && isNum(band[1]) && band[0]! <= band[1]!;
  const inBand = hasBand && wt >= band![0]! && wt <= band![1]!;
  const margin = hasBand ? band![1]! - wt : undefined;
  const wState: CellState = !hasBand ? "none" : inBand ? "ok" : "alert";
  return {
    big: wt.toFixed(1),
    unit: "kg",
    delta: !hasBand
      ? null
      : { dir: "flat", text: inBand ? t("atleta:sdWtInBand") : t("atleta:sdWtOut"), note: t("atleta:sdYourCategory"), state: inBand ? "ok" : "alert" },
    stats: [
      { label: t("atleta:sdWtWeight"), value: `${wt.toFixed(1)} kg`, state: wState },
      { label: t("atleta:sdWtBand"), value: hasBand ? `${band![0]}–${band![1]} kg` : "—" },
      { label: t("atleta:sdWtMargin"), value: margin == null ? "—" : `${margin.toFixed(1)} kg`, state: margin == null ? "none" : margin >= 0 ? "ok" : "alert" },
    ],
    read: !hasBand
      ? t("atleta:sdWtReadNone")
      : inBand
        ? t("atleta:sdWtReadIn")
        : wt > band![1]!
          ? t("atleta:sdWtReadOver")
          : t("atleta:sdWtReadUnder"),
  };
}
