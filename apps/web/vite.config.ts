import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Single-file (`--mode singlefile`) inlines the favicon and drops the manifest link, so the one
 * portable `.html` has zero external local references (the icon `<img>` is inlined via the asset
 * import in AthleteShell; JS/CSS are inlined by viteSingleFile). Only the remote Google Fonts
 * `@import` in theme.css stays — fonts need internet, otherwise the app falls back to system fonts.
 */
function singlefileHtmlCleanup(): Plugin {
  return {
    name: "holyoly-singlefile-html-cleanup",
    transformIndexHtml(html) {
      const svg = readFileSync(new URL("./public/icon.svg", import.meta.url), "utf8");
      const dataUri = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
      return html
        // favicon → inline data URI (Vite may emit the path as "./icon.svg" or "/icon.svg";
        // match either, replacing the whole href so no stray "." leaks through).
        .replace(/(href=")\.?\/icon\.svg(")/g, `$1${dataUri}$2`)
        .replace(/\s*<link rel="manifest"[^>]*>/, "") // PWA manifest is meaningless for file://
        .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, ""); // same — no home screen icon for file://
    },
  };
}

/** English copy for the English-by-default demo build (`--mode demo-en`). */
const DEMO_EN = {
  description: "Weightlifting macrocycles — coach ⇄ athlete.",
  lang: "en",
};

/**
 * `--mode demo-en` (pnpm --filter @holy-oly/web build:demo-en): the standalone demo, English by
 * default. The app side (VITE_DEFAULT_LANG in .env.demo-en) starts first-time visitors in English;
 * this plugin makes the static shell match — `<html lang>`, the description meta (what a link
 * preview shows) and the PWA manifest description/lang. Default builds never load it.
 */
function demoEnShell(): Plugin {
  let outDir = "dist";
  let root = process.cwd();
  return {
    name: "holyoly-demo-en-shell",
    configResolved(cfg) {
      outDir = cfg.build.outDir;
      root = cfg.root;
    },
    transformIndexHtml(html) {
      return html
        .replace(/<html lang="[^"]*"/, `<html lang="${DEMO_EN.lang}"`)
        .replace(/(<meta name="description" content=")[^"]*(")/, `$1${DEMO_EN.description}$2`);
    },
    // public/ is copied into the bundle output after generateBundle, so patch the manifest on close.
    closeBundle() {
      const file = resolve(root, outDir, "manifest.webmanifest");
      if (!existsSync(file)) return;
      const manifest = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
      manifest.description = DEMO_EN.description;
      manifest.lang = DEMO_EN.lang;
      writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
    },
  };
}

export default defineConfig(({ mode }) => {
  const singlefile = mode === "singlefile";
  const demoEn = mode === "demo-en";
  return {
    plugins: [react(), ...(singlefile ? [viteSingleFile(), singlefileHtmlCleanup()] : []), ...(demoEn ? [demoEnShell()] : [])],
    server: { port: 8743 },
    build: {
      // No public source maps in production (security-review H5): don't leak internal structure.
      sourcemap: false,
      // Single-file: inline ALL assets as data URIs so nothing lives outside the one .html.
      ...(singlefile ? { assetsInlineLimit: 100 * 1024 * 1024 } : {}),
    },
    test: { environment: "jsdom", globals: true, setupFiles: "./src/test-setup.ts" },
  };
});
