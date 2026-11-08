import { describe, test, expect } from "vitest";
import { MOVEMENTS, COMPLEXES, programmableName } from "@holy-oly/core";
import { movementNameEn, programmableNameEn, movementLabel } from "./movementName";

describe("English movement nomenclature", () => {
  test("base lifts use coach terminology", () => {
    expect(movementNameEn("arranque")).toBe("Snatch");
    expect(movementNameEn("cargada-envion")).toBe("Clean & Jerk");
    expect(movementNameEn("buenos-dias")).toBe("Good morning");
    expect(movementNameEn("hiperextension")).toBe("Hyperextension");
    expect(movementNameEn("sentadilla")).toBe("Back squat");
    expect(movementNameEn("jerk-dip")).toBe("Jerk dip");
  });

  test("modifiers compose: power / hang / blocks / jerk type", () => {
    expect(movementNameEn("arranque.potencia")).toBe("Power snatch");
    expect(movementNameEn("cargada.potencia")).toBe("Power clean");
    expect(movementNameEn("arranque.colgado.rodilla")).toBe("Hang snatch (knee)");
    expect(movementNameEn("arranque.potencia.colgado.rodilla")).toBe("Hang power snatch (knee)");
    expect(movementNameEn("tiron-arranque.bloques.alto")).toBe("Snatch pull from blocks (high)");
    expect(movementNameEn("envion.tijera")).toBe("Split jerk");
  });

  test("complexes derive their notation from the links", () => {
    expect(programmableNameEn("cx.tiron-arranque+arranque")).toBe("Snatch pull + Snatch (2+1)");
    expect(programmableNameEn("cx.arranque-potencia+arranque")).toBe("Power snatch + Snatch (1+1)");
  });

  test("every catalog variant and complex has an English name with no Spanish leftovers", () => {
    const ids = [...MOVEMENTS.map((m) => m.id), ...COMPLEXES.map((c) => c.id)];
    for (const id of ids) {
      const en = programmableNameEn(id);
      expect(en, id).toBeTruthy();
      expect(en!, id).not.toMatch(/[áéíóúñ]|\b(de|desde|con|tir[oó]n|arranque|carg|sentadilla|envi[oó]n)\b/i);
    }
  });

  test("movementLabel: es keeps the stored name; en falls back for unknown ids", () => {
    expect(movementLabel("arranque", "es", "Arranque")).toBe("Arranque");
    expect(movementLabel("arranque", "es")).toBe(programmableName("arranque"));
    expect(movementLabel("arranque", "en", "Arranque")).toBe("Snatch");
    expect(movementLabel("custom-thing", "en", "Mi ejercicio")).toBe("Mi ejercicio");
  });
});
