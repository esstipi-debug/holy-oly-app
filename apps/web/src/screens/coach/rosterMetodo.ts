import type { TFunction } from "i18next";

const METODO_TO_MACRO_ID: Record<string, string> = {
  "Ruso 5D": "ruso-5d",
  "USA Intermedio": "usa-intermedio",
  "Coreano 5D": "coreano-5d",
  "Búlgaro 6D": "bulgaro-6d",
  "Polaco 5D": "polaco-5d",
  "Híbrido 5D": "hibrido-5d",
  "Colombiano 5D": "colombiano-5d",
};

/** Projects the seeded or assigned macro method string into the active UI locale. */
export function localizeMetodo(t: TFunction, metodo: string, macroId?: string): string {
  const mid = macroId ?? METODO_TO_MACRO_ID[metodo];
  if (mid) return t(`domain:macro.${mid}.name`, { defaultValue: metodo });
  if (metodo === "Cubano Int.") return t("roster:cubanoIntShort", { defaultValue: metodo });
  return metodo;
}
