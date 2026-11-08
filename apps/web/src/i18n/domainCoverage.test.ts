import { describe, test, expect } from "vitest";
import {
  MACROCYCLES, MACROCYCLE_FAMILIES, WELLNESS_TIPS, WELLNESS_ITEMS, PHASE_PROFILE,
} from "@holy-oly/core";
import domain from "./locales/es-419/domain.json";

/**
 * Domain-projection coverage guard. Core returns data + ids; the web projects `id → t("domain:…")`
 * with DYNAMIC keys (e.g. `domain:tip.${tip.id}.title`), which the parity test cannot see: a core
 * entry added without a catalog entry renders the raw key. This test walks the core source arrays
 * and asserts the es-419 base has every key the UI builds (parity.test.ts then guarantees `en` and
 * `pt-BR` mirror it).
 */

function get(path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), domain);
}
function missing(paths: string[]): string[] {
  return paths.filter((p) => typeof get(p) !== "string" || (get(p) as string).trim() === "");
}

describe("domain catalog covers every core id the UI projects", () => {
  test("wellness tips: topic/title/body", () => {
    const keys = WELLNESS_TIPS.flatMap((t) => ["topic", "title", "body"].map((f) => `tip.${t.id}.${f}`));
    expect(missing(keys)).toEqual([]);
  });

  test("wellness items: label/q/lo/hi", () => {
    const keys = WELLNESS_ITEMS.flatMap((i) => ["label", "q", "lo", "hi"].map((f) => `wellnessItem.${i.field}.${f}`));
    expect(missing(keys)).toEqual([]);
  });

  test("schools (macro families): name/character", () => {
    const keys = MACROCYCLE_FAMILIES.flatMap((f) => ["name", "character"].map((k) => `school.${f}.${k}`));
    expect(missing(keys)).toEqual([]);
  });

  test("macros: name/desc/bestFor + every phase name/focus", () => {
    const keys = MACROCYCLES.flatMap((m) => [
      `macro.${m.id}.name`, `macro.${m.id}.desc`, `macro.${m.id}.bestFor`,
      ...m.phaseProfile.flatMap((p) => [`macro.${m.id}.phase.${p.key}.name`, `macro.${m.id}.phase.${p.key}.focus`]),
    ]);
    expect(missing(keys)).toEqual([]);
  });

  test("engine (Prilepin) phases: label/rationale", () => {
    const keys = Object.keys(PHASE_PROFILE).flatMap((p) => ["label", "rationale"].map((f) => `enginePhase.${p}.${f}`));
    expect(missing(keys)).toEqual([]);
  });

  test("readiness bands: headline/rationale", () => {
    const keys = ["green", "amber", "red"].flatMap((b) => ["headline", "rationale"].map((f) => `readiness.${b}.${f}`));
    expect(missing(keys)).toEqual([]);
  });
});
