import { useState, type CSSProperties, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { forgotPassword } from "./authClient";

const input: CSSProperties = {
  width: "100%", boxSizing: "border-box", marginTop: 6, padding: "10px 12px", borderRadius: 10,
  border: "1px solid color-mix(in srgb,var(--wl-text) 16%,transparent)", background: "var(--wl-surface)",
  color: "var(--wl-text)", fontFamily: "var(--wl-display)", fontSize: 14,
};

export function ForgotPasswordScreen() {
  const { t } = useTranslation("auth");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("forgot.sendFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--wl-bg)", display: "grid", placeItems: "center", padding: 16 }}>
      <form onSubmit={onSubmit} style={{ width: "100%", maxWidth: 360, background: "var(--wl-surface)", borderRadius: 18, padding: 20, border: "1px solid color-mix(in srgb,var(--wl-text) 8%,transparent)" }}>
        <h1 style={{ margin: 0, fontFamily: "var(--wl-display)", fontSize: 20 }}>{t("forgot.title")}</h1>
        <p style={{ fontFamily: "var(--mono)", fontSize: 11, color: "var(--wl-muted)", marginTop: 8 }}>
          {t("forgot.intro")}
        </p>
        {!sent ? (
          <>
            <label style={{ fontFamily: "var(--mono)", fontSize: 10, color: "var(--wl-muted)", marginTop: 12, display: "block" }}>{t("fields.email")}</label>
            <input style={input} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            {error && <div role="alert" style={{ marginTop: 12, color: "var(--wl-danger)", fontFamily: "var(--mono)", fontSize: 11 }}>{error}</div>}
            <button type="submit" disabled={busy} style={{ width: "100%", marginTop: 16, padding: 12, borderRadius: 12, border: 0, background: "var(--wl-accent)", color: "var(--wl-on-accent, var(--wl-bg))", fontWeight: 800, cursor: busy ? "default" : "pointer" }}>
              {busy ? "..." : t("forgot.submit")}
            </button>
          </>
        ) : (
          <p style={{ marginTop: 16, color: "var(--wl-text)" }}>{t("forgot.done")}</p>
        )}
        <Link to="/login" style={{ display: "block", marginTop: 14, fontFamily: "var(--mono)", fontSize: 12, color: "var(--wl-muted)" }}>{t("common:backToLogin")}</Link>
      </form>
    </div>
  );
}
