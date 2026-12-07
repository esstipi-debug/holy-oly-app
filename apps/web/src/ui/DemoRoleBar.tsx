import type { CSSProperties } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { API_ENABLED } from "../data/apiConfig";

const barStyle: CSSProperties = {
  position: "sticky",
  top: 0,
  zIndex: 35,
  background: "color-mix(in srgb, var(--wl-bg) 92%, transparent)",
  borderBottom: "1px solid color-mix(in srgb, var(--wl-text) 10%, transparent)",
  backdropFilter: "blur(8px)",
  WebkitBackdropFilter: "blur(8px)",
};

const innerStyle: CSSProperties = {
  maxWidth: 390,
  margin: "0 auto",
  padding: "6px 12px",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
};

const landingStyle: CSSProperties = {
  fontFamily: "var(--mono)",
  fontSize: 10.5,
  color: "var(--wl-muted)",
  textDecoration: "none",
  whiteSpace: "nowrap",
};

const demoLabelStyle: CSSProperties = {
  fontFamily: "var(--mono)",
  fontSize: 9.5,
  letterSpacing: ".12em",
  textTransform: "uppercase",
  color: "var(--wl-muted)",
};

const pillGroupStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 2,
  padding: 2,
  borderRadius: 999,
  background: "var(--wl-surface)",
  border: "1px solid color-mix(in srgb, var(--wl-text) 12%, transparent)",
};

const pillLinkStyle = (active: boolean): CSSProperties => ({
  padding: "4px 11px",
  borderRadius: 999,
  fontFamily: "var(--mono)",
  fontSize: 10.5,
  fontWeight: active ? 700 : 500,
  textDecoration: "none",
  color: active ? "var(--wl-on-accent, var(--wl-bg))" : "var(--wl-muted)",
  background: active ? "var(--wl-accent)" : "transparent",
  transition: "background 120ms ease, color 120ms ease",
});

/**
 * Standalone/demo role switcher mounted in both CoachShell and AthleteShell.
 * Hidden whenever API_ENABLED is true (real auth sessions belong to one role).
 * Reads API_ENABLED directly instead of useAuth() so shell unit tests without <AuthProvider> pass.
 */
export function DemoRoleBar({
  landingUrl = import.meta.env.VITE_LANDING_URL,
}: {
  landingUrl?: string;
} = {}) {
  const { t } = useTranslation("common");
  const { pathname } = useLocation();

  if (API_ENABLED) return null;

  const isAthlete = pathname.startsWith("/atleta");
  const isCoach = !isAthlete;

  return (
    <div style={barStyle} data-testid="demo-role-bar">
      <div style={innerStyle}>
        {landingUrl ? (
          <a href={landingUrl} style={landingStyle}>
            {t("demoBar.landing")}
          </a>
        ) : (
          <span style={demoLabelStyle}>{"DEMO"}</span>
        )}
        <nav aria-label={t("demoBar.aria")} style={pillGroupStyle}>
          <Link
            to="/coach"
            aria-current={isCoach ? "page" : undefined}
            style={pillLinkStyle(isCoach)}
          >
            {t("demoBar.coach")}
          </Link>
          <Link
            to="/atleta"
            aria-current={isAthlete ? "page" : undefined}
            style={pillLinkStyle(isAthlete)}
          >
            {t("demoBar.athlete")}
          </Link>
        </nav>
      </div>
    </div>
  );
}
