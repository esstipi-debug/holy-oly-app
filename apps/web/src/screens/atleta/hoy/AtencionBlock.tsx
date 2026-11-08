import { useTranslation } from "react-i18next";
import type { StreakHeadsUp, WatchedWellnessField } from "@holy-oly/core";
import { STATUS } from "../../../ui/status";

/** Copy del aviso (catálogo `atleta:atn*`). Consecuencia REVERSIBLE y sentida; jamás
 *  readiness/sobreentrenamiento/RPE (HR-1). */
const ITEM_KEY: Record<WatchedWellnessField, "Sueno" | "Estres" | "Fatiga" | "Dolor" | "Motivacion"> = {
  sueno: "Sueno", estres: "Estres", fatiga: "Fatiga", dolor: "Dolor", motivacion: "Motivacion",
};

/** Bloque "Atención" de Hoy: aparece SOLO con una racha activa (si esto sigue, va a pasar X).
 *  Reusa la clase .ho-titular del Titular para no agregar CSS. */
export function AtencionBlock({ headsUp }: { headsUp: StreakHeadsUp | null | undefined }) {
  const { t } = useTranslation("atleta");
  if (!headsUp) return null;
  const { item, days, severity } = headsUp;
  const col = severity === "alert" ? STATUS.alert : STATUS.warn;
  const k = ITEM_KEY[item];
  const action = severity === "alert" || item === "dolor" ? t("atnToCoach") : t(`atnAction${k}`);
  return (
    <section aria-label={t("atnLabel")} className="ho-titular" style={{
      background: `color-mix(in srgb, ${col} 14%, transparent)`,
      borderColor: `color-mix(in srgb, ${col} 45%, transparent)`,
    }}>
      <div className="ho-titular__row">
        <span className="ho-titular__dot" style={{ background: col, boxShadow: `0 0 18px ${col}99` }} />
        <div>
          <div className="ho-titular__lbl">{t("atnLabel")}</div>
          <div className="ho-titular__st" style={{ color: col }}>{t(`atnHeadline${k}`, { days })}</div>
        </div>
      </div>
      <p className="ho-titular__msg">{t("atnIfContinues")} <b>{t(`atnConseq${k}`)}</b>. {action}</p>
    </section>
  );
}
