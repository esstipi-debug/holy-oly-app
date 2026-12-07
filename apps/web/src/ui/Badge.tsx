import type { ReactNode } from "react";
export function Badge({ children, tone }: { children: ReactNode; tone?: "ok" | "warn" | "alert" }) {
  const c = tone ? `var(--${tone})` : "var(--wl-accent)";
  return <span style={{ color: c, border: `1px solid color-mix(in srgb, ${c} 38%, transparent)`, background: `color-mix(in srgb, ${c} 14%, transparent)`,
    fontFamily: "var(--mono)", fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 99 }}>{children}</span>;
}
