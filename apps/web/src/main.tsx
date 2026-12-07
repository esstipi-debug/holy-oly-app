import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import i18n from "./i18n";
import { router } from "./app/router";
import "./styles/index.css";
import "./hooks/pwaInstallStore";

// http(s) only — the file:// single-file build (see vite.config.ts) can't register a SW.
// A no-op-caching SW is what Chrome's install-prompt algorithm checks for before firing
// `beforeinstallprompt` (see usePwaInstall.ts) — this isn't for offline support.
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
}

// Flip the non-blocking Google Fonts stylesheet to "all" from this external module script
// so Helmet CSP `script-src 'self'` remains strict (no inline `onload=` handler).
const gfonts = document.getElementById("ho-gfonts");
if (gfonts instanceof HTMLLinkElement) {
  if (gfonts.sheet) {
    gfonts.media = "all";
  } else {
    gfonts.addEventListener("load", () => { gfonts.media = "all"; }, { once: true });
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nextProvider i18n={i18n}>
      <Suspense fallback={<div aria-busy="true" style={{ minHeight: "100vh", background: "var(--wl-bg)" }} />}>
        <RouterProvider router={router} />
      </Suspense>
    </I18nextProvider>
  </React.StrictMode>
);
