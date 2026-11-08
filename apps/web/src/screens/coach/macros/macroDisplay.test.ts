import { describe, test, expect } from "vitest";
import i18n from "../../../i18n";
import { macroDuration, macroFrequency, macroWeeksStat, macroDaysStat } from "./macroDisplay";

describe("macro duration / frequency display", () => {
  test("English", async () => {
    await i18n.changeLanguage("en");
    const t = i18n.t.bind(i18n);
    expect(macroDuration(t, "12 semanas")).toBe("12 weeks");
    expect(macroDuration(t, "1 semana")).toBe("1 week");
    expect(macroDuration(t, "10-12 semanas")).toBe("10-12 weeks");
    expect(macroDuration(t, "modular")).toBe("Modular");
    expect(macroFrequency(t, "5d/sem")).toBe("5d/wk");
    expect(macroFrequency(t, "4-5d/sem")).toBe("4-5d/wk");
    expect(macroFrequency(t, "variable")).toBe("Variable");
    expect(macroWeeksStat(t, "10-12 semanas")).toBe("10-12");
    expect(macroDaysStat(t, "variable")).toBe("Variable");
  });

  test("Spanish is unchanged", async () => {
    await i18n.changeLanguage("es-419");
    const t = i18n.t.bind(i18n);
    expect(macroDuration(t, "12 semanas")).toBe("12 semanas");
    expect(macroFrequency(t, "5d/sem")).toBe("5d/sem");
    await i18n.changeLanguage("es-419");
  });
});
