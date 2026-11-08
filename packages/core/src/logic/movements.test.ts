import { describe, it, expect } from "vitest";
import { MOVEMENT_BASES } from "../data/movements";
import {
  MOVEMENTS, computeComplexity, computeLoads, movementDisplayName, getMovement,
  getBase, variantsOf, canonicalVariant, simplerVariants, substitutesOf, movementsForRm, searchMovements,
} from "./movements";

describe("computeLoads (scores de carga — 4 dimensiones, D5)", () => {
  const base = { snc: 9, axial: 6, metabolica: 4 }; // arranque
  it("sin modificadores devuelve los base loads", () => {
    expect(computeLoads(base, { flags: [] })).toEqual({ snc: 9, axial: 6, metabolica: 4 });
  });
  it("potencia baja snc; bloques/colgado bajan snc y axial", () => {
    expect(computeLoads(base, { captura: "potencia", flags: [] }).snc).toBe(8);
    const hang = computeLoads(base, { origen: "colgado", posicion: "rodilla", flags: [] });
    expect(hang.snc).toBe(8);
    expect(hang.axial).toBe(5);
  });
  it("el tipo de segundo tiempo (tijera/empuje/potencia) no cambia el snc", () => {
    const j = { snc: 8, axial: 6, metabolica: 3 }; // segundo tiempo
    for (const tipoEnvion of ["tijera", "empuje", "potencia"] as const) {
      expect(computeLoads(j, { tipoEnvion, flags: [] }).snc).toBe(8);
    }
  });
  it("pausa/tempo suben metabolica; deficit sube axial; sin-recibida baja snc — dimensiones independientes", () => {
    const r = computeLoads(base, { flags: ["pausa", "deficit"] });
    expect(r).toEqual({ snc: 9, axial: 7, metabolica: 5 });
    expect(computeLoads(base, { flags: ["tempo"] }).metabolica).toBe(5);
    expect(computeLoads(base, { flags: ["sin-recibida"] }).snc).toBe(8);
  });
  it("clampa cada dimensión a 1..10", () => {
    expect(computeLoads({ snc: 1, axial: 1, metabolica: 10 }, { captura: "potencia", origen: "colgado", flags: ["pausa"] }))
      .toEqual({ snc: 1, axial: 1, metabolica: 10 });
  });
  it("las variantes generadas llevan loads derivados (hang power snatch: snc 9-1-1=7)", () => {
    const m = getMovement("arranque.potencia.colgado.rodilla");
    expect(m!.loads).toEqual({ snc: 7, axial: 5, metabolica: 4 });
    expect(getMovement("arranque")!.loads).toEqual({ snc: 9, axial: 6, metabolica: 4 });
  });
  it("toda base declara baseLoads 1..10 y repsMax ≥ 1 (enComplejo ≤ aislado)", () => {
    for (const b of MOVEMENT_BASES) {
      for (const v of Object.values(b.baseLoads)) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(10); }
      expect(b.repsMax.enComplejo).toBeGreaterThanOrEqual(1);
      expect(b.repsMax.aislado).toBeGreaterThanOrEqual(b.repsMax.enComplejo);
    }
  });
});

describe("MOVEMENT_BASES (catalog integrity)", () => {
  it("has unique base ids", () => {
    const ids = MOVEMENT_BASES.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("every substituteBases id refers to an existing base", () => {
    const ids = new Set(MOVEMENT_BASES.map((b) => b.id));
    for (const b of MOVEMENT_BASES) for (const s of b.substituteBases) expect(ids.has(s)).toBe(true);
  });
  it("every rmRef is one of the 5 valid values", () => {
    const valid = new Set(["arranque", "envion", "sentadilla", "frente", "none"]);
    for (const b of MOVEMENT_BASES) expect(valid.has(b.rmRef)).toBe(true);
  });
});

describe("computeComplexity", () => {
  it("applies the deltas and clamps to 1..12", () => {
    expect(computeComplexity(9, { flags: [] })).toBe(9); // full from floor
    expect(computeComplexity(9, { captura: "potencia", origen: "colgado", posicion: "rodilla", flags: [] })).toBe(5); // hang power snatch (rodilla)
    expect(computeComplexity(9, { captura: "potencia", origen: "colgado", posicion: "alto", flags: [] })).toBe(4); // above-knee: even easier
    // monotonic within the hang/blocks family, and all still < the full lift from the floor (9):
    expect(computeComplexity(9, { captura: "completo", origen: "colgado", posicion: "bajo", flags: [] })).toBe(8); // below-knee hardest of the hang variants
    expect(computeComplexity(9, { captura: "completo", origen: "colgado", posicion: "alto", flags: [] })).toBe(6);
    expect(computeComplexity(7, { tipoEnvion: "potencia", flags: [] })).toBe(6); // empuje/potencia: −1
    expect(computeComplexity(7, { tipoEnvion: "tijera", flags: [] })).toBe(7);    // tijera: sin delta
    expect(computeComplexity(2, { flags: ["pausa", "tempo"] })).toBe(4);
    expect(computeComplexity(2, { captura: "potencia", flags: [] })).toBe(1); // clamp ≥1
  });
});

describe("movementDisplayName", () => {
  it("composes the Spanish name from base + modifiers", () => {
    expect(movementDisplayName("Arranque", { captura: "potencia", origen: "colgado", posicion: "rodilla", flags: [] }))
      .toBe("Arranque de potencia desde colgado (rodilla)"); // "desde colgado": neutro de género (curaduría 06-11)
    expect(movementDisplayName("Segundo tiempo", { tipoEnvion: "tijera", flags: [] })).toBe("Segundo tiempo en tijera");
    expect(movementDisplayName("Sentadilla trasera", { flags: ["pausa"] })).toBe("Sentadilla trasera con pausa");
    expect(movementDisplayName("Arranque", { captura: "completo", origen: "piso", flags: [] })).toBe("Arranque");
  });
});

describe("MOVEMENTS (generation)", () => {
  it("generates the full variant set (74 = 67 + 7 bases nuevas sin ejes)", () => {
    expect(MOVEMENTS.length).toBe(74);
  });
  it("las 7 bases nuevas existen con su rmRef (slice entrenamientos-distintivos)", () => {
    expect(getMovement("snatch-balance")!.rmRef).toBe("arranque");
    expect(getMovement("jerk-dip")!.rmRef).toBe("envion");
    expect(getMovement("sots-press")!.rmRef).toBe("arranque");
    expect(getMovement("remo-menton")!.rmRef).toBe("envion");
    expect(getMovement("press-banca")!.rmRef).toBe("none");
    expect(getMovement("hiperextension")!.rmRef).toBe("none");
    expect(getMovement("salto-cajon")!.rmRef).toBe("none");
  });
  it("the canonical full snatch from floor is id 'arranque'", () => {
    const a = getMovement("arranque");
    expect(a).toBeDefined();
    expect(a!.rmRef).toBe("arranque");
    expect(a!.complexity).toBe(9);
  });
  it("hang power snatch (rodilla) exists with the derived id/name/complexity", () => {
    const m = getMovement("arranque.potencia.colgado.rodilla");
    expect(m).toBeDefined();
    expect(m!.rmRef).toBe("arranque");
    expect(m!.complexity).toBe(5);
    expect(m!.name).toContain("potencia");
    expect(m!.name).toContain("colgado");
  });
  it("posición never appears with origen 'piso'; ids are unique", () => {
    for (const m of MOVEMENTS) if (m.modifiers.origen === "piso") expect(m.modifiers.posicion).toBeUndefined();
    const ids = MOVEMENTS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MOVEMENTS) expect(m.complexity).toBeGreaterThanOrEqual(1);
  });
  it("the jerk has no bare 'envion' id (always a tipoEnvion suffix)", () => {
    expect(getMovement("envion")).toBeUndefined();
    expect(getMovement("envion.tijera")).toBeDefined();
  });
  it("el segundo tiempo viene en exactamente 3 variantes reales — NO existe un 'segundo tiempo de fuerza' (owner 2026-11-08)", () => {
    const tipos = MOVEMENTS.filter((m) => m.baseId === "envion").map((m) => m.modifiers.tipoEnvion).sort();
    expect(tipos).toEqual(["empuje", "potencia", "tijera"]);
    expect(getMovement("envion.fuerza")).toBeUndefined();
  });
});

describe("query helpers", () => {
  it("variantsOf returns a base's variants sorted by complexity desc", () => {
    const vs = variantsOf("arranque");
    expect(vs.length).toBe(14);
    expect(vs[0]!.id).toBe("arranque"); // full from floor, complexity 9
    for (let i = 1; i < vs.length; i++) expect(vs[i - 1]!.complexity).toBeGreaterThanOrEqual(vs[i]!.complexity);
  });
  it("canonicalVariant picks the most-complex variant (split jerk for envión)", () => {
    expect(canonicalVariant("arranque")!.id).toBe("arranque");
    expect(canonicalVariant("envion")!.id).toBe("envion.tijera");
    expect(canonicalVariant("sentadilla")!.id).toBe("sentadilla");
  });
  it("simplerVariants = same base, lower complexity (lower the complexity)", () => {
    const s = simplerVariants("arranque");
    expect(s.every((m) => m.complexity < 9)).toBe(true);
    expect(s.some((m) => m.id === "arranque")).toBe(false); // excludes the full lift itself
    expect(s.length).toBe(13);
  });
  it("substitutesOf resolves substituteBases to their canonical variants", () => {
    const subs = substitutesOf("arranque").map((m) => m.id);
    expect(subs).toContain("tiron-arranque");
    expect(subs).toContain("sentadilla-overhead");
  });
  it("movementsForRm filters by the referenced RM", () => {
    expect(movementsForRm("frente").some((m) => m.baseId === "sentadilla-frente")).toBe(true);
    expect(movementsForRm("frente").every((m) => m.rmRef === "frente")).toBe(true);
  });
  it("searchMovements matches Spanish and English terms (accent-insensitive)", () => {
    expect(searchMovements("hang power snatch").some((m) => m.id === "arranque.potencia.colgado.rodilla")).toBe(true);
    expect(searchMovements("arranque potencia colgado").some((m) => m.modifiers.origen === "colgado")).toBe(true);
    expect(searchMovements("sentadilla frontal").some((m) => m.baseId === "sentadilla-frente")).toBe(true);
    expect(searchMovements("").length).toBe(0);
  });
  it("getBase returns the base definition", () => {
    expect(getBase("arranque")!.aliasEn).toBe("Snatch");
    expect(getBase("nope")).toBeUndefined();
  });
  it("simplerVariants / substitutesOf return [] for an unknown id", () => {
    expect(simplerVariants("nonexistent")).toEqual([]);
    expect(substitutesOf("nonexistent")).toEqual([]);
  });
});

describe("accesorios rmRef", () => {
  it("accesorios referencian su RM (no quedan 'none')", () => {
    expect(getMovement("sentadilla-overhead")?.rmRef).toBe("arranque");
    expect(getMovement("press-empuje")?.rmRef).toBe("envion");
    expect(getMovement("press-hombros")?.rmRef).toBe("envion");
    expect(getMovement("peso-muerto-rumano")?.rmRef).toBe("sentadilla");
    expect(getMovement("buenos-dias")?.rmRef).toBe("sentadilla");
    expect(getMovement("remo")?.rmRef).toBe("envion");
  });
});
