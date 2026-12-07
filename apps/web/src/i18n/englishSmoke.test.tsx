import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MACROCYCLES, type CoachRisk, type MacroHistoryView, type MeHeatDays } from "@holy-oly/core";
import i18n from "./index";
import { formatMovementName } from "./useMovementName";
import { AtencionBlock } from "../screens/atleta/hoy/AtencionBlock";
import { MacroCard } from "../screens/coach/macros/MacroCard";
import { AtletaMiniCard } from "../screens/coach/atletas/AtletaMiniCard";
import { MacroHistoryList } from "../ui/MacroHistoryList";
import { SignalHeat } from "../screens/atleta/progreso/SignalHeat";
import type { RosterRow } from "../screens/coach/roster";

const ES_LEAKS = [
  "Atención",
  "sueño bajo",
  "semanas",
  "días/sem",
  "Último ciclo",
  "Completados",
  "Arranque",
  "Cargada",
  "Sentadilla",
  "Ruso",
  "Búlgaro",
  "días seguidos",
];

function assertNoSpanishLeaks(text: string): void {
  for (const token of ES_LEAKS) {
    expect(text).not.toContain(token);
  }
}

const NAMESPACES = ["common", "atleta", "macros", "domain", "roster"] as const;

beforeEach(async () => {
  await i18n.changeLanguage("en");
  await i18n.loadNamespaces([...NAMESPACES]);
});

afterEach(async () => {
  await i18n.changeLanguage("es-419");
  await i18n.loadNamespaces([...NAMESPACES]);
});

describe("English i18n smoke tests", () => {
  it("formats movements and complexes in English without Spanish nomenclature", () => {
    const samples = [
      [formatMovementName("arranque", "en"), "Snatch"],
      [formatMovementName("cargada-envion", "en"), "Clean and Jerk"],
      [formatMovementName("arranque.potencia", "en"), "Power Snatch"],
      [formatMovementName("arranque.colgado.rodilla", "en"), "Hang (Knee) Snatch"],
      [formatMovementName("envion.tijera", "en"), "Split Jerk"],
      [formatMovementName("cx.cargada+frontal+2t", "en"), "Clean + Front squat + Split Jerk (1+1+1)"],
    ] as const;

    for (const [actual, expected] of samples) {
      expect(actual).toBe(expected);
      assertNoSpanishLeaks(actual);
    }
  });

  it("renders AtencionBlock in English without Spanish copy", () => {
    const { container } = render(
      <AtencionBlock headsUp={{ item: "sueno", days: 3, severity: "warn", alsoStreaking: [] }} />,
    );
    expect(screen.getByText("Heads-up")).toBeInTheDocument();
    expect(screen.getByText(/sleeping poorly for 3 days/)).toBeInTheDocument();
    expect(screen.getByText(/prioritize rest/i)).toBeInTheDocument();
    assertNoSpanishLeaks(container.textContent ?? "");
  });

  it("renders MacroCard in English without Spanish copy", () => {
    const cubano = MACROCYCLES.find((m) => m.id === "cubano-int-5d")!;
    const { container } = render(<MacroCard macro={cubano} onOpen={() => {}} />);
    expect(screen.getByText("Cuban Intermediate 5D")).toBeInTheDocument();
    expect(screen.getByText("12 weeks")).toBeInTheDocument();
    expect(screen.getByText("5d/wk")).toBeInTheDocument();
    expect(screen.getByText("Intermediate")).toBeInTheDocument();
    expect(screen.getByText("INTENSITY")).toBeInTheDocument();
    assertNoSpanishLeaks(container.textContent ?? "");
  });

  it("renders AtletaMiniCard and risk chips in English without Spanish copy", () => {
    const riskOverload: CoachRisk = {
      item: "sueno",
      days: 4,
      severity: "alert",
      alsoStreaking: [],
      acwrSustained: true,
      readinessBand: "red",
      loadNote: "sobrecarga",
    };
    const row: RosterRow = {
      id: "mara",
      nombre: "Mara V.",
      iniciales: "MV",
      metodo: "Ruso 5D",
      macroId: "ruso-5d",
      compite: true,
      acwr: 1.62,
      rec: 41,
      cell: "alert",
      readiness: 28,
      trend: -9,
      cat: "64 kg",
      history: ["ok", "ok", "warn", "alert", "warn", "alert", "alert"],
      needsRm: true,
      risk: riskOverload,
    };

    const { container, rerender } = render(<AtletaMiniCard row={row} onPick={() => {}} />);
    expect(screen.getByText(/Russian 5D/)).toBeInTheDocument();
    expect(screen.getByText("Missing 1RM")).toBeInTheDocument();
    expect(screen.getByText(/Overload risk/)).toBeInTheDocument();
    assertNoSpanishLeaks(container.textContent ?? "");

    rerender(
      <AtletaMiniCard
        row={{ ...row, risk: { ...riskOverload, loadNote: null } }}
        onPick={() => {}}
      />,
    );
    expect(screen.getByText(/Sleep 4d/)).toBeInTheDocument();
    assertNoSpanishLeaks(container.textContent ?? "");
  });

  it("renders MacroHistoryList in English without Spanish copy", () => {
    const view: MacroHistoryView = {
      cyclesDone: 2,
      avgAdherencePct: 83,
      entries: [
        {
          macroId: "ruso-5d",
          macroName: "Ruso 5D",
          ordinal: 2,
          startDate: "2025-05-12",
          endDate: "2025-08-31",
          weeks: 16,
          sessionsDone: 76,
          sessionsTotal: 80,
          adherencePct: 95,
          rmEnd: { arranque: 78, envion: 98, sentadilla: 130, frente: 105 },
        },
        {
          macroId: "bulgaro-6d",
          macroName: "Búlgaro 6D",
          ordinal: 1,
          startDate: "2025-01-06",
          endDate: "2025-04-27",
          weeks: 12,
          sessionsDone: 56,
          sessionsTotal: 72,
          adherencePct: 78,
          rmEnd: { arranque: 70, envion: 90, sentadilla: 120, frente: 96 },
        },
      ],
    };
    const { container } = render(<MacroHistoryList view={view} audience="coach" />);
    expect(screen.getByText(/2 cycles · 83% adherence/)).toBeInTheDocument();
    expect(screen.getByText("Russian 5D")).toBeInTheDocument();
    expect(screen.getByText("Bulgarian 6D")).toBeInTheDocument();
    expect(screen.getByText(/76\/80 sessions/)).toBeInTheDocument();
    expect(screen.getAllByText(/Closing 1RM/).length).toBeGreaterThan(0);
    assertNoSpanishLeaks(container.textContent ?? "");
  });

  it("renders SignalHeat in English without Spanish copy", () => {
    const heatDay = (
      iso: string,
      over: Partial<MeHeatDays["weeks"][number]["days"][number]> = {},
    ): MeHeatDays["weeks"][number]["days"][number] => ({
      iso,
      future: false,
      today: false,
      trained: false,
      kg: 0,
      sessions: 0,
      wellness: null,
      bw: null,
      hrv: null,
      rhr: null,
      ...over,
    });
    const heatData: MeHeatDays = {
      today: "2026-06-10",
      weeks: [
        {
          startIso: "2026-06-08",
          days: [
            heatDay("2026-06-08", {
              trained: true,
              kg: 8200,
              sessions: 1,
              wellness: 78,
              bw: 80.5,
              hrv: 70,
              rhr: 50,
            }),
            heatDay("2026-06-09"),
            heatDay("2026-06-10", { today: true }),
            heatDay("2026-06-11", { future: true }),
            heatDay("2026-06-12", { future: true }),
            heatDay("2026-06-13", { future: true }),
            heatDay("2026-06-14", { future: true }),
          ],
        },
      ],
      anchorWeekIdx: 0,
      macroFromIdx: -1,
      macroToIdx: -1,
      weightBand: [80, 81],
      hrvBase: 70,
      rhrBase: 50,
    };

    const { container } = render(<SignalHeat data={heatData} signal="carga" active />);
    expect(screen.getByText(/days trained/)).toBeInTheDocument();
    expect(screen.getByText(/rest/)).toBeInTheDocument();
    assertNoSpanishLeaks(container.textContent ?? "");
  });
});
