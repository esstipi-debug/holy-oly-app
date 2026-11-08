import { describe, test, expect, beforeAll, afterAll } from "vitest";
import { render } from "@testing-library/react";
import { MACROCYCLES, SCHOOL_DNA, dnaForFamily, type MonitorSeries, type MeHeatDays } from "@holy-oly/core";
import i18n from ".";
import { AtencionBlock } from "../screens/atleta/hoy/AtencionBlock";
import { phaseLabel } from "../screens/atleta/ciclo/cycleView";
import { focusTag, levelLabel } from "../screens/coach/macros/macroFilter";
import { signatureGroups, intensitySignature } from "../screens/coach/macros/composition";
import { riskItemLabel } from "../screens/coach/atletas/AtletaMiniCard";
import { cargaDisplay, recuperacionDisplay, bienestarDisplay, pesoDisplay } from "../screens/atleta/progreso/signalData";
import { heatSpecFor } from "../screens/atleta/progreso/heatSpecs";
import { ROSTER_HINT_IDS, localizeSeedCompName } from "../data/seeds";
import { movementNameEn } from "./movementName";
import { MOVEMENTS } from "@holy-oly/core";

/**
 * English-surface guard: the copy built OUTSIDE JSX (pure helpers, label maps, derived strings) must
 * come out in English with the UI in English — none of the Spanish leftovers the old hardcoded maps
 * produced. The browser-level check is scripts/i18n/scan-english-leaks.mjs; this is its fast unit twin.
 */
const SPANISH = /[áéíóúñ¿¡]|\b(de|del|la|las|los|el|para|con|sin|tu|tus|semana|semanas|días|sesión|sesiones|tocá|llevás)\b/i;
const noSpanish = (label: string, s: string): void => { expect(s, label).not.toMatch(SPANISH); };

const series: MonitorSeries = {
  weeks: 6, acute: [800, 900, 1000, 1100, 1200, 1300], hrv: [70, 70, 70, 70, 70, 74], hrvBase: 70,
  rhr: [50, 50, 50, 50, 50, 50], rhrBase: 50, imr: [100, 100, 100, 100, 100, 100],
  wellness: [75, 75, 75, 75, 75, 60], recovery: [80, 80, 80, 80, 80, 80], bodyweight: [81, 81, 81, 81, 81, 81], weightBand: [80, 82],
};

describe("English surface", () => {
  beforeAll(async () => { await i18n.changeLanguage("en"); });
  afterAll(async () => { await i18n.changeLanguage("es-419"); });

  test("cycle phases", () => {
    expect(phaseLabel("lutea")).toBe("Luteal");
    expect(phaseLabel("menstruacion")).toBe("Menstruation");
    expect(phaseLabel("folicular")).toBe("Follicular");
  });

  test("macro filter / composition labels", () => {
    for (const m of MACROCYCLES) { noSpanish(`focus ${m.id}`, focusTag(m)); noSpanish(`level ${m.id}`, levelLabel(m.level)); }
    for (const dna of SCHOOL_DNA) {
      noSpanish(`bias ${dna.family}`, intensitySignature(dna));
      for (const g of signatureGroups(dna, (id) => movementNameEn(id) ?? id)) noSpanish(`slot ${g.slot}`, g.label);
    }
    expect(dnaForFamily("Búlgaro")).toBeTruthy();
  });

  test("risk item labels", () => {
    const t = i18n.t.bind(i18n);
    for (const k of ["sueno", "estres", "fatiga", "dolor", "motivacion"]) noSpanish(`risk ${k}`, riskItemLabel(t, k));
  });

  test("progress derivations (signalData + heat specs)", () => {
    for (const d of [cargaDisplay(series), recuperacionDisplay(series), bienestarDisplay(series), pesoDisplay(series)]) {
      expect(d).toBeTruthy();
      noSpanish("read", d!.read);
      for (const s of d!.stats) { noSpanish(`stat ${s.label}`, s.label); if (s.sub) noSpanish(`sub ${s.label}`, s.sub); }
      if (d!.delta) { noSpanish("delta", d!.delta.text); noSpanish("note", d!.delta.note); }
    }
    const data = { hrvBase: 70, weightBand: [80, 82], weeks: [], macroFromIdx: -1, macroToIdx: -1 } as unknown as MeHeatDays;
    const day = { iso: "2026-01-01", future: false, trained: true, kg: 8000, sessions: 2, hrv: 72, rhr: 50, wellness: 80, bw: 81 };
    for (const key of ["carga", "recuperacion", "bienestar", "peso"] as const) {
      const spec = heatSpecFor(key, data);
      noSpanish(`${key} legend`, spec.legendLo + " " + spec.legendHi);
      noSpanish(`${key} value`, spec.value(day as never));
      noSpanish(`${key} future`, spec.value({ ...day, future: true } as never));
      noSpanish(`${key} summary`, spec.summary([day as never]));
      noSpanish(`${key} empty`, spec.summary([]));
    }
  });

  test("heads-up block renders English for every watched item", () => {
    for (const item of ["sueno", "estres", "fatiga", "dolor", "motivacion"] as const) {
      const { container, unmount } = render(<AtencionBlock headsUp={{ item, days: 4, severity: "warn", alsoStreaking: [] }} />);
      noSpanish(`atn ${item}`, container.textContent ?? "");
      unmount();
    }
  });

  test("demo seed: hints exist in every locale; competition names localize without touching user names", () => {
    expect(localizeSeedCompName("Nacional", "en")).toBe("Nationals");
    expect(localizeSeedCompName("Nationals", "es-419")).toBe("Nacional");
    expect(localizeSeedCompName("Mi torneo", "en")).toBe("Mi torneo");
    for (const id of ROSTER_HINT_IDS) noSpanish(`hint ${id}`, i18n.t(`roster:demoHint.${id}`));
  });

  test("every movement variant has an English name", () => {
    for (const m of MOVEMENTS) noSpanish(m.id, movementNameEn(m.id) ?? "");
  });
});
