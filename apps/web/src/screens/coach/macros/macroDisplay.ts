import type { TFunction } from "i18next";

/**
 * Display strings for the catalog's `duration` / `frequency` fields. Core stores them as Spanish
 * display strings ("12 semanas", "5d/sem", "10-12 semanas", "modular", "variable"); the web parses
 * the structure and renders it through the `domain` catalog (ICU plural for the week count), so
 * nothing Spanish reaches an English or Portuguese UI. Unknown shapes fall through verbatim.
 */

/** "12 semanas" → "12 weeks"; "10-12 semanas" → "10-12 weeks"; "modular" → "Modular". */
export function macroDuration(t: TFunction, duration: string): string {
  const d = duration.trim();
  const one = /^(\d+)\s*semanas?$/i.exec(d);
  if (one) return t("domain:duration.weeks", { count: Number(one[1]) });
  const range = /^(\d+)\s*-\s*(\d+)\s*semanas?$/i.exec(d);
  if (range) return t("domain:duration.weeksRange", { from: range[1], to: range[2] });
  if (/^modular$/i.test(d)) return t("domain:duration.modular");
  return d;
}

/** "5d/sem" → "5d/wk"; "4-5d/sem" → "4-5d/wk"; "variable" → "variable". */
export function macroFrequency(t: TFunction, frequency: string): string {
  const f = frequency.trim();
  const m = /^(\d+(?:\s*-\s*\d+)?)\s*d\/sem$/i.exec(f);
  if (m) return t("domain:frequency.perWeek", { days: m[1]!.replace(/\s/g, "") });
  if (/^variable$/i.test(f)) return t("domain:frequency.variable");
  return f;
}

/** The bare number/range for the "weeks" stat box ("12", "10-12"); "modular" is translated. */
export function macroWeeksStat(t: TFunction, duration: string): string {
  const d = duration.replace(/\s*semanas?/i, "").trim();
  return /^modular$/i.test(d) ? t("domain:duration.modular") : d;
}

/** The bare number/range for the "days" stat box ("5", "4-5"); "variable" is translated. */
export function macroDaysStat(t: TFunction, frequency: string): string {
  const f = frequency.replace(/d\/sem/i, "").trim();
  return /^variable$/i.test(f) ? t("domain:frequency.variable") : f;
}
