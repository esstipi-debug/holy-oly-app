import { getBase, getComplex, getMovement, isComplexId, programmableName } from "@holy-oly/core";
import type { MovementFlag, Posicion, TipoEnvion } from "@holy-oly/core";

/**
 * English movement nomenclature (weightlifting-coach usage). Core stores the Spanish catalog and
 * never calls i18next; the web builds the English display name from the SAME structured data
 * (base `aliasEn` + modifiers, complex links) — ids stay the persisted keys, only the label changes.
 * Which language is shown is decided by `resolveMovementLang` (see ./movementLang, ./useMovementName).
 */

/** Base names where the coach-facing English term differs from the catalog `aliasEn`. */
const BASE_EN_OVERRIDE: Record<string, string> = {
  "cargada-envion": "Clean & Jerk",
  hiperextension: "Hyperextension",
};

const POSITION_EN: Record<Posicion, string> = { alto: "high", rodilla: "knee", bajo: "low" };
const JERK_EN: Record<TipoEnvion, string> = {
  tijera: "Split jerk", empuje: "Push jerk", potencia: "Power jerk", fuerza: "Strength jerk",
};
const FLAG_EN: Record<MovementFlag, string> = {
  pausa: "with pause", deficit: "with deficit", tempo: "tempo", "sin-recibida": "no catch",
};

const lowerFirst = (s: string): string => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

function baseNameEn(baseId: string, fallback: string): string {
  return BASE_EN_OVERRIDE[baseId] ?? getBase(baseId)?.aliasEn ?? fallback;
}

/** English display name of a generated movement variant (or the id when unknown). */
export function movementNameEn(id: string): string | undefined {
  const m = getMovement(id);
  if (!m) return undefined;
  const base = baseNameEn(m.baseId, m.name);
  const mod = m.modifiers;
  let name: string;
  if (mod.tipoEnvion) {
    name = JERK_EN[mod.tipoEnvion];
  } else {
    name = mod.captura === "potencia" ? `Power ${lowerFirst(base)}` : base;
  }
  const pos = mod.posicion ? ` (${POSITION_EN[mod.posicion]})` : "";
  if (mod.origen === "colgado") name = `Hang ${lowerFirst(name)}${pos}`;
  else if (mod.origen === "bloques") name = `${name} from blocks${pos}`;
  for (const f of mod.flags) name += ` ${FLAG_EN[f]}`;
  return name;
}

/** English display name of a programmable id: a variant, or a complex with its rep notation. */
export function programmableNameEn(id: string): string | undefined {
  if (isComplexId(id)) {
    const c = getComplex(id);
    if (!c) return undefined;
    const parts = c.links.map((l) => movementNameEn(l.movementId) ?? l.movementId);
    return `${parts.join(" + ")} (${c.links.map((l) => l.reps).join("+")})`;
  }
  return movementNameEn(id);
}

/**
 * Display name for a movement/complex id in the resolved movement language. `fallback` is the
 * name stored with the row (Spanish, as persisted); it is kept verbatim for "es" so Spanish output
 * is byte-for-byte what it was, and used in "en" only when the id is not in the catalog.
 */
export function movementLabel(id: string, lang: "es" | "en", fallback?: string): string {
  if (lang === "en") return programmableNameEn(id) ?? fallback ?? id;
  return fallback ?? programmableName(id);
}
