import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { useLocale } from "./useLocale";
import { DEFAULT_LANG, TOGGLE_LANGS, type Lang } from "./config";

const SHORT: Record<Lang, string> = { "es-419": "ES", "es-AR": "AR", en: "EN", "pt-BR": "PT" };

/**
 * Global language switch (EN / ES / PT). Bound to the app-wide locale — persists the choice and updates
 * <html lang>. Reuses the shared `SegmentedTabs` primitive so it inherits the `.ho-seg` styling.
 * es-AR highlights "ES" in this toggle; exposing it explicitly is a later refinement.
 */
export function LanguageToggle({ style }: { style?: CSSProperties }) {
  const { t } = useTranslation();
  const { lang, setLang } = useLocale();
  const options = TOGGLE_LANGS.map((l) => [l, SHORT[l]] as const);
  const value: Lang = lang === "es-AR" ? "es-419" : TOGGLE_LANGS.includes(lang) ? lang : DEFAULT_LANG;
  return (
    <SegmentedTabs ariaLabel={t("language")} options={options} value={value} onChange={setLang} style={style} />
  );
}
