import { Trans, useTranslation } from "react-i18next";
import type { StreakHeadsUp } from "@holy-oly/core";

/** Bloque "Atención" de Hoy: aparece SOLO con una racha activa (si esto sigue, va a pasar X).
 *  Reusa la clase .ho-titular del Titular para no agregar CSS. */
export function AtencionBlock({ headsUp }: { headsUp: StreakHeadsUp | null | undefined }) {
  const { t } = useTranslation("atleta");
  if (!headsUp) return null;
  const { item, days, severity } = headsUp;
  const col = severity === "alert" ? "var(--alert)" : "var(--warn)";
  const action = severity === "alert" || item === "dolor" ? t("atencionToCoach") : t(`atencionAction.${item}`);
  const factor = t(`atencionFactor.${item}`);
  const conseq = t(`atencionConseq.${item}`);
  return (
    <section aria-label={t("atencionLabel")} className="ho-titular" style={{
      background: `color-mix(in srgb, ${col} 14%, transparent)`,
      borderColor: `color-mix(in srgb, ${col} 45%, transparent)`,
    }}>
      <div className="ho-titular__row">
        <span className="ho-titular__dot" style={{ background: col, boxShadow: `0 0 18px color-mix(in srgb, ${col} 60%, transparent)` }} />
        <div>
          <div className="ho-titular__lbl">{t("atencionLabel")}</div>
          <div className="ho-titular__st" style={{ color: col }}>{t("atencionDays", { days, factor })}</div>
        </div>
      </div>
      <p className="ho-titular__msg">
        <Trans t={t} i18nKey="atencionIfContinues" values={{ conseq, action }} components={{ b: <b /> }} />
      </p>
    </section>
  );
}
