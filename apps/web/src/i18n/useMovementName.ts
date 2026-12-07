import { useCallback } from "react";
import { getBase, getComplex, getMovement, isComplexId, programmableName, type MovementFlag, type Posicion, type TipoEnvion } from "@holy-oly/core";
import { useMovementLang } from "./useMovementLang";

const FLAG_EN: Record<MovementFlag, string> = {
  pausa: "Paused",
  deficit: "Deficit",
  tempo: "Tempo",
  "sin-recibida": "No-Foot",
};

const POS_EN: Record<Posicion, string> = {
  alto: "High",
  rodilla: "Knee",
  bajo: "Low",
};

const JERK_TYPE_EN: Record<TipoEnvion, string> = {
  tijera: "Split",
  empuje: "Push",
  potencia: "Power",
  fuerza: "Squat",
};

/**
 * Formats a movement or complex ID into the active movement nomenclature ("es" | "en").
 * Pure helper usable both inside React hooks and outside React (e.g. composition builders).
 */
export function formatMovementName(id: string, lang: "es" | "en", fallback?: string): string {
  if (!id) return fallback ?? "";
  if (lang === "es") {
    if (fallback) return fallback;
    const c = getComplex(id);
    if (c) return c.name;
    const m = getMovement(id);
    if (m) return m.name;
    const b = getBase(id);
    if (b) return b.name;
    const p = programmableName(id);
    if (p !== id) return p;
    return fallback ?? id;
  }

  if (isComplexId(id)) {
    const c = getComplex(id);
    if (c) {
      const names = c.links.map((l) => formatMovementName(l.movementId, "en")).join(" + ");
      const reps = c.links.map((l) => l.reps).join("+");
      return `${names} (${reps})`;
    }
  }

  const m = getMovement(id);
  if (!m) {
    const b = getBase(id);
    if (b?.aliasEn) return b.aliasEn;
    return fallback ?? id;
  }

  const b = getBase(m.baseId);
  let base = b?.aliasEn ?? b?.name ?? m.name;

  const mods = m.modifiers;
  if (mods.tipoEnvion) {
    const j = JERK_TYPE_EN[mods.tipoEnvion];
    if (/\bJerk$/i.test(base)) {
      base = base.replace(/\bJerk$/i, `${j} Jerk`);
    } else {
      base = `${j} ${base}`;
    }
  }

  const flags = mods.flags.map((f) => FLAG_EN[f]);
  const hang = mods.origen === "colgado"
    ? (mods.posicion === "alto" ? "High Hang" : mods.posicion === "bajo" ? "Low Hang" : mods.posicion === "rodilla" ? "Hang (Knee)" : "Hang")
    : undefined;
  const power = mods.captura === "potencia" ? "Power" : undefined;
  const blocks = mods.origen === "bloques"
    ? (mods.posicion ? `from Blocks (${POS_EN[mods.posicion]})` : "from Blocks")
    : undefined;

  return [...flags, hang, power, base, blocks].filter(Boolean).join(" ");
}

/** Reactive formatter bound to the user's movement-language preference (Auto / ES / EN). */
export function useMovementName(): (id: string, fallback?: string) => string {
  const { resolved } = useMovementLang();
  return useCallback(
    (id: string, fallback?: string) => formatMovementName(id, resolved, fallback),
    [resolved],
  );
}
