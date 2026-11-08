/**
 * Config por señal del mapa de calor (rediseño 0110): nivel de color (0–4), texto de detalle al
 * tocar un día, y resumen de la ventana. Lee las celdas REALES de MeHeatDays. INTOCABLE: la carga
 * NUNCA muestra RPE (HR-1) — sólo tonelaje + nº de sesiones.
 */
import type { TFunction } from "i18next";
import type { HeatDayCell, MeHeatDays } from "@holy-oly/core";
import i18n from "../../../i18n";
import { formatNumber } from "../../../lib/format";

export type SignalKey = "carga" | "recuperacion" | "bienestar" | "peso";

export interface HeatSpec {
  legendLo: string;
  legendHi: string;
  /** -1 = futuro/sin dato (gris/contorno) · 0 = sin registro ese día · 1..4 = intensidad. */
  level(cell: HeatDayCell): number;
  /** Texto del panel de detalle al tocar un día (clickable sólo si level≥0 o es competencia). */
  value(cell: HeatDayCell): string;
  /** Hint cuando no hay día seleccionado: resumen honesto de la ventana visible. */
  summary(cells: HeatDayCell[]): string;
}

/** Tonnes with one decimal, in the active locale's decimal separator (es: 7,5 · en: 7.5). */
const tons = (kg: number, lang: string): string =>
  formatNumber(kg / 1000, lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mean = (xs: number[]): number => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
const past = (cells: HeatDayCell[]): HeatDayCell[] => cells.filter((d) => !d.future);

function cargaSpec(t: TFunction, lang: string): HeatSpec {
  return {
    legendLo: t("atleta:hsLegendRest"),
    legendHi: t("atleta:hsLegendVolume"),
    level: (d) => {
      if (d.future) return -1;
      if (!d.trained) return 0;
      if (d.comp) return 4;
      return d.kg >= 13000 ? 4 : d.kg >= 10000 ? 3 : d.kg >= 7000 ? 2 : 1;
    },
    // NUNCA RPE: sólo tonelaje + nº de sesiones (HR-1).
    value: (d) => {
      if (d.future) return t("atleta:hsNextComp");
      if (!d.trained) return t("atleta:hsRest");
      return t("atleta:hsCargaDay", { tons: tons(d.kg, lang), count: d.sessions });
    },
    summary: (cells) => {
      const ds = past(cells).filter((d) => d.trained);
      const tot = ds.reduce((a, d) => a + d.kg, 0);
      return ds.length ? t("atleta:hsCargaSummary", { days: ds.length, tons: tons(tot, lang) }) : t("atleta:hsCargaEmpty");
    },
  };
}

function recuperacionSpec(t: TFunction, base?: number): HeatSpec {
  const rel = (hrv: number): number => (base != null ? hrv - base : 0);
  return {
    legendLo: t("atleta:hsLegendRecLo"),
    legendHi: t("atleta:hsLegendRecHi"),
    level: (d) => {
      if (d.future) return -1;
      if (d.hrv == null) return 0;
      const r = rel(d.hrv);
      return r >= 3 ? 4 : r >= 0 ? 3 : r >= -4 ? 2 : 1;
    },
    value: (d) => {
      if (d.future) return t("atleta:hsNextComp");
      if (d.hrv == null) return t("atleta:hsNoRecord");
      return d.rhr != null ? t("atleta:hsHrvDayRhr", { hrv: d.hrv, rhr: d.rhr }) : t("atleta:hsHrvDay", { hrv: d.hrv });
    },
    summary: (cells) => {
      const hs = past(cells).map((d) => d.hrv).filter((v): v is number => v != null);
      return hs.length ? t("atleta:hsHrvSummary", { ms: mean(hs) }) : t("atleta:hsHrvSummaryNone");
    },
  };
}

function bienestarSpec(t: TFunction): HeatSpec {
  return {
    legendLo: t("atleta:hsLegendLow"),
    legendHi: t("atleta:hsLegendHigh"),
    level: (d) => {
      if (d.future) return -1;
      if (d.wellness == null) return 0;
      return d.wellness >= 82 ? 4 : d.wellness >= 74 ? 3 : d.wellness >= 66 ? 2 : 1;
    },
    value: (d) => {
      if (d.future) return t("atleta:hsNextComp");
      if (d.wellness == null) return t("atleta:hsNoRecord");
      return t("atleta:hsWbDay", { n: d.wellness });
    },
    summary: (cells) => {
      const ws = past(cells).map((d) => d.wellness).filter((v): v is number => v != null);
      return ws.length ? t("atleta:hsWbSummary", { n: mean(ws) }) : t("atleta:hsWbSummaryNone");
    },
  };
}

function pesoSpec(t: TFunction, band?: [number, number]): HeatSpec {
  const lo = band?.[0];
  const hi = band?.[1];
  return {
    legendLo: t("atleta:hsLegendFar"),
    legendHi: t("atleta:hsLegendInBand"),
    level: (d) => {
      if (d.future) return -1;
      if (d.bw == null) return 0;
      if (lo == null || hi == null) return 1; // sin banda: la escala "lejos↔en banda" no aplica → nivel mínimo, sin insinuar "en banda"
      if (d.bw >= lo && d.bw <= hi) return 4;
      if (d.bw <= hi + 0.8) return 3;
      if (d.bw <= hi + 1.8) return 2;
      return 1;
    },
    value: (d) => {
      if (d.future) return t("atleta:hsNextComp");
      if (d.bw == null) return t("atleta:hsNoRecord");
      if (lo == null || hi == null) return `${d.bw.toFixed(1)} kg`;
      const inb = d.bw >= lo && d.bw <= hi;
      const kg = d.bw.toFixed(1);
      return inb ? t("atleta:hsWtInBandDay", { kg }) : d.bw > hi ? t("atleta:hsWtOverDay", { kg }) : t("atleta:hsWtUnderDay", { kg });
    },
    summary: (cells) => {
      const ds = past(cells).filter((d) => d.bw != null);
      if (!ds.length) return t("atleta:hsWtSummaryNone");
      if (lo == null || hi == null) return t("atleta:hsWtSummaryNoBand", { count: ds.length });
      const inBand = ds.filter((d) => d.bw! >= lo && d.bw! <= hi).length;
      return t("atleta:hsWtSummary", { count: inBand });
    },
  };
}

/** Devuelve el HeatSpec de una señal, parametrizado con las bases reales del atleta. */
export function heatSpecFor(
  key: SignalKey,
  data: MeHeatDays,
  t: TFunction = i18n.t.bind(i18n) as TFunction,
  lang: string = i18n.resolvedLanguage ?? "es-419",
): HeatSpec {
  switch (key) {
    case "carga": return cargaSpec(t, lang);
    case "recuperacion": return recuperacionSpec(t, data.hrvBase);
    case "bienestar": return bienestarSpec(t);
    case "peso": return pesoSpec(t, data.weightBand);
  }
}
