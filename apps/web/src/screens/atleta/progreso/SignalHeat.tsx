/**
 * Mi Progreso · mapa de calor de calendario por señal (port del mock 0110). Ventanas Año/Macro/12
 * sem, detalle al tocar el día y diamante de competencia. Lee MeHeatDays (datos REALES por día) +
 * el HeatSpec de la señal (nivel/valor/leyenda). Presentacional puro. NUNCA muestra RPE.
 */
import { useState, useMemo, useCallback, useEffect, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { MeHeatDays, HeatWeekRow, HeatDayCell } from "@holy-oly/core";
import { heatSpecFor, type SignalKey } from "./heatSpecs";
import { useLocale } from "../../../i18n/useLocale";
import { formatDate } from "../../../lib/format";
import "./heatmap.css";

// Row labels like GitHub: alternate rows only (Monday-first) — Mon / Wed / Fri, via Intl.
const DOW_ROW_SLOTS = [-1, 1, -1, 3, -1, 5, -1] as const;
const STORAGE = "ho:heat-window";

const monthOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCMonth();
// 2024-01-01 is a Monday → weekday index n (1 = Mon … 5 = Fri) maps to day 1 + (n - 1).
const weekdayShort = (n: number, lang: string): string =>
  formatDate(new Date(Date.UTC(2024, 0, n)), lang, { weekday: "short", timeZone: "UTC" });

interface WinDef { key: string; label: string }
// dimensiones por ventana: [gap px, alto banda meses px, alto/ancho de celda px]
const DIMS: Record<string, { gap: number; monh: number; cell: number }> = {
  ano: { gap: 1.6, monh: 13, cell: 3.8 },
  macro: { gap: 3.2, monh: 14, cell: 14.5 },
  "12": { gap: 4, monh: 14, cell: 20 },
};

function MonthLabels({ weeks, lang }: { weeks: HeatWeekRow[]; lang: string }) {
  const marks: { i: number; m: number }[] = [];
  let prev = -1;
  weeks.forEach((wk, i) => {
    const m = monthOf(wk.startIso);
    if (m !== prev) { marks.push({ i, m }); prev = m; }
  });
  const n = weeks.length || 1;
  return (
    <div className="hm-months">
      {marks.map((mk, k) => {
        if (k > 0 && mk.i - marks[k - 1]!.i < 2) return null; // evita pisar etiquetas en vistas anchas
        return <span key={k} className="hm-month" style={{ left: `${(mk.i / n) * 100}%` }}>{formatDate(new Date(Date.UTC(2024, mk.m, 1)), lang, { month: "short", timeZone: "UTC" })}</span>;
      })}
    </div>
  );
}

export function SignalHeat({ data, signal, active = true }: { data: MeHeatDays; signal: SignalKey; active?: boolean }) {
  const { t } = useTranslation("atleta");
  const { lang } = useLocale();
  const fmtDate = useCallback(
    (iso: string): string => formatDate(new Date(`${iso}T00:00:00Z`), lang, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }),
    [lang],
  );
  const spec = useMemo(() => heatSpecFor(signal, data, t, lang), [signal, data, t, lang]);
  const windows = useMemo<WinDef[]>(() => {
    const w: WinDef[] = [{ key: "ano", label: t("sighWindowYear") }];
    if (data.macroFromIdx >= 0) w.push({ key: "macro", label: t("sighWindowMacro") });
    w.push({ key: "12", label: t("sighWindow12Weeks") });
    return w;
  }, [data.macroFromIdx, t]);
  const defaultWin = data.macroFromIdx >= 0 ? "macro" : "12";

  const [win, setWin] = useState<string>(() => {
    try { const v = localStorage.getItem(STORAGE); if (v && DIMS[v]) return v; } catch { /* noop */ }
    return defaultWin;
  });
  // la ventana elegida puede no existir para este atleta (p.ej. "macro" sin macro) → cae al default
  const winKey = windows.some((w) => w.key === win) ? win : defaultWin;
  const [selIso, setSelIso] = useState<string | null>(null);

  const weeks = useMemo<HeatWeekRow[]>(() => {
    const all = data.weeks;
    if (winKey === "macro" && data.macroFromIdx >= 0) return all.slice(data.macroFromIdx, data.macroToIdx + 1);
    if (winKey === "12") return all.slice(Math.max(0, all.length - 12));
    return all;
  }, [data, winKey]);

  const chooseWin = useCallback((k: string) => {
    setWin(k);
    try { localStorage.setItem(STORAGE, k); } catch { /* noop */ }
  }, []);

  const sel = useMemo<HeatDayCell | null>(() => {
    if (!selIso) return null;
    for (const wk of weeks) {
      const d = wk.days.find((x) => x.iso === selIso);
      if (d) return d;
    }
    return null;
  }, [selIso, weeks]);
  useEffect(() => { if (selIso && !sel) setSelIso(null); }, [selIso, sel]);

  const dims = DIMS[winKey] ?? DIMS["12"]!;
  const styleVars = { "--hm-gap": `${dims.gap}px`, "--hm-monh": `${dims.monh}px`, "--hm-cell": `${dims.cell}px` } as CSSProperties;
  const allCells = useMemo(() => weeks.flatMap((w) => w.days), [weeks]);

  return (
    <div className="hm">
      <div className="hm-windows" role="tablist" aria-label={t("sighTimeWindow")}>
        {windows.map((w) => (
          <button key={w.key} type="button" role="tab" aria-selected={winKey === w.key}
            className={"hm-win" + (winKey === w.key ? " is-on" : "")} onClick={() => chooseWin(w.key)}>{w.label}</button>
        ))}
      </div>

      <div className={"hm-cal" + (active ? " is-draw" : "")} key={winKey} style={styleVars}>
        <div className="hm-dows" aria-hidden>
          {DOW_ROW_SLOTS.map((n, i) => <span key={i} className="hm-dow">{n < 0 ? "" : weekdayShort(n, lang)}</span>)}
        </div>
        <div className="hm-main">
          <MonthLabels weeks={weeks} lang={lang} />
          <div className="hm-grid">
            {weeks.map((wk, wi) => (
              <div key={wi} className="hm-col">
                {wk.days.map((day) => {
                  const lv = spec.level(day);
                  const isSel = day.iso === selIso;
                  const cls = "hm-cell"
                    + (lv < 0 ? " is-future" : " l" + lv)
                    + (day.comp ? " is-comp" : "")
                    + (day.today ? " is-today" : "")
                    + (isSel ? " is-sel" : "");
                  const clickable = lv >= 0 || day.comp != null;
                  return (
                    <button key={day.iso} type="button" className={cls}
                      aria-label={`${fmtDate(day.iso)}${day.comp ? ` · ${day.comp.name}` : ""}`}
                      onClick={clickable ? () => setSelIso(isSel ? null : day.iso) : undefined}
                      tabIndex={clickable ? 0 : -1} />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="hm-legend">
        <span>{spec.legendLo}</span>
        <span className="hm-scale">{[0, 1, 2, 3, 4].map((l) => <span key={l} className={"hm-swatch l" + l} />)}</span>
        <span>{spec.legendHi}</span>
        <span className="hm-legend__comp"><span className="hm-legend__diam" />{t("sighCompetition")}</span>
      </div>

      <div className={"hm-detail" + (sel?.comp ? " is-comp" : "")} key={selIso ?? "none"}>
        {sel ? (
          <>
            <div className="hm-detail__date">{fmtDate(sel.iso)}{sel.today ? ` · ${t("sighToday")}` : ""}</div>
            <div className="hm-detail__val">{spec.value(sel)}</div>
            {sel.comp && <div className="hm-detail__comp">{sel.comp.name} · {sel.comp.note}</div>}
          </>
        ) : (
          <div className="hm-detail__hint">{spec.summary(allCells)}</div>
        )}
      </div>
    </div>
  );
}
