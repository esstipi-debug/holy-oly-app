import type { Macrocycle, SchoolDNA, SlotKind } from "@holy-oly/core";
import { ALL_RECIPES, instantiatePrescription, programmableName } from "@holy-oly/core";

/**
 * Lectura de composición de un macro para la pantalla del coach: traduce el ADN de la escuela
 * (data, packages/core/data/schools.ts) en lo que un coach curioso quiere ver — qué movimientos
 * lo definen, qué deja fuera a propósito y dónde paran los porcentajes. Puro y presentacional;
 * los nombres salen de la librería oficial (`programmableName`), jamás un id crudo.
 */

/** Orden de presentación de los slots: el gesto de competencia primero, accesorio al final. */
export const SLOT_ORDER: readonly SlotKind[] = [
  "olimpico", "complejo", "tiron", "rodilla", "empuje", "bisagra", "metabolico",
];

export const SLOT_LABEL: Record<SlotKind, string> = {
  olimpico: "Levantamientos",
  complejo: "Complejos",
  tiron: "Tirones",
  rodilla: "Sentadillas",
  empuje: "Empujes / jerk",
  bisagra: "Cadena posterior",
  metabolico: "Accesorio funcional",
};

type TFn = (key: string) => string;

export function displayName(id: string, formatName?: (id: string) => string): string {
  if (formatName) {
    const formatted = formatName(id);
    if (formatted !== id) return formatted;
  }
  const n = programmableName(id);
  if (n !== id) return n;
  return id.replace(/[.\-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface SignatureGroup { slot: SlotKind; label: string; names: string[] }

/** Movimientos firma de la escuela agrupados por slot (orden gesto→accesorio); cada grupo con
 *  sus nombres ordenados por preferencia de rotación (weight desc). Los slots vacíos se omiten. */
export function signatureGroups(dna: SchoolDNA, t?: TFn, formatName?: (id: string) => string): SignatureGroup[] {
  const groups: SignatureGroup[] = [];
  for (const slot of SLOT_ORDER) {
    const items = dna.repertoire[slot];
    if (!items || items.length === 0) continue;
    const names = [...items].sort((a, b) => b.weight - a.weight).map((it) => displayName(it.id, formatName));
    const label = t ? t(`macros:compSlot.${slot}`) : SLOT_LABEL[slot];
    groups.push({ slot, label, names });
  }
  return groups;
}

/** Lo que la escuela DEJA FUERA a propósito (forbidden) → nombres legibles. */
export function excludedNames(dna: SchoolDNA, formatName?: (id: string) => string): string[] {
  return dna.forbidden.map((id) => displayName(id, formatName));
}

/** Carácter de dosis en una línea: dónde del corredor paran los % y cuándo aparecen los singles. */
export function intensitySignature(dna: SchoolDNA, t?: TFn): string {
  const bias = dna.dosage.mainBias === "high"
    ? (t ? t("macros:compBiasHigh") : "Trabaja en el techo del corredor de cada fase")
    : dna.dosage.mainBias === "low"
      ? (t ? t("macros:compBiasLow") : "Porcentajes moderados — calidad y velocidad por serie")
      : (t ? t("macros:compBiasMid") : "Porcentajes medios del corredor de cada fase");
  const sp = dna.dosage.singlesPhases;
  if (sp.length === 0) return bias;
  const early = sp.includes("base") || sp.includes("fuerza");
  const singles = early
    ? (t ? t("macros:compSinglesEarly") : " · singles pesados desde temprano")
    : (t ? t("macros:compSinglesPeak") : " · singles en el pico");
  return bias + singles;
}

export interface TypicalExercise { movementId: string; name: string; sets: number; reps: number; pct?: number }
export interface TypicalSession { day: number; exercises: TypicalExercise[] }

/**
 * La semana representativa de una fase — su PRIMERA semana, sesión por sesión, con cada ejercicio
 * y su % (los kg nacen recién al asignar, derivados de los RMs del atleta). Toda semana de una
 * fase comparte plantilla, así que la primera la representa. Sin receta sesión-por-sesión → null
 * (empty-state honesto; jamás se inventa una sesión). Fase inexistente → null.
 */
export function typicalWeek(macro: Macrocycle, phaseKey: string, formatName?: (id: string) => string): TypicalSession[] | null {
  const phase = macro.phaseProfile.find((p) => p.key === phaseKey);
  if (!phase) return null;
  const totalWeeks = macro.phaseProfile[macro.phaseProfile.length - 1]?.weeks[1] ?? 0;
  const rows = instantiatePrescription(ALL_RECIPES, macro, totalWeeks);
  const week = phase.weeks[0];
  const byDay = new Map<number, TypicalExercise[]>();
  for (const r of rows.filter((r) => r.week === week).sort((a, b) => a.order - b.order)) {
    if (!byDay.has(r.sessionIdx)) byDay.set(r.sessionIdx, []);
    const fallback = programmableName(r.movementId);
    byDay.get(r.sessionIdx)!.push({
      movementId: r.movementId,
      name: formatName ? formatName(r.movementId) : fallback,
      sets: r.sets, reps: r.reps,
      ...(r.pct != null ? { pct: r.pct } : {}),
    });
  }
  if (byDay.size === 0) return null;
  return [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([day, exercises]) => ({ day, exercises }));
}

/** ¿El macro tiene receta sesión-por-sesión? (gate de la sección «Semana tipo» — evita un
 *  encabezado huérfano cuando un programa sólo tiene el reparto de fases). */
export function hasTypicalWeek(macro: Macrocycle): boolean {
  return ALL_RECIPES.some((r) => r.macroId === macro.id);
}
