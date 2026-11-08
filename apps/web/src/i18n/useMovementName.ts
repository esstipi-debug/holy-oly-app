import { useCallback } from "react";
import { useMovementLang } from "./useMovementLang";
import { movementLabel } from "./movementName";

/**
 * `name(id, storedName?)` → the movement/complex display name in the resolved movement language
 * ("auto" follows the UI: English UI → English nomenclature). Pass the stored name as the fallback
 * so custom/unknown ids and Spanish output are unchanged.
 */
export function useMovementName(): (id: string, fallback?: string) => string {
  const { resolved } = useMovementLang();
  return useCallback((id: string, fallback?: string) => movementLabel(id, resolved, fallback), [resolved]);
}
