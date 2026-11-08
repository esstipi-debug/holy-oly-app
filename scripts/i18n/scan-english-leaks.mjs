// Holy Oly — English leak scanner for the standalone demo (LocalRepository, no API).
//
// Walks every demo route with ?lng=en, opens the drill-down toggles, and reports any text a
// visitor would see that is NOT English: raw i18n keys (missing catalog entries) and Spanish
// leftovers (hardcoded copy, seed text, helper strings). It is the acceptance check for
// "the demo reads 100% in English".
//
//   pnpm --filter @holy-oly/web build            # standalone build (no VITE_API_ENABLED)
//   pnpm --filter @holy-oly/web preview          # serves on http://localhost:8743
//   node scripts/i18n/scan-english-leaks.mjs [baseUrl] [--json report.json]
//
// Exit code 0 = no findings, 1 = findings (printed grouped by text, with the routes where seen).
// Proper nouns that legitimately carry accents (athlete names, language names) live in ALLOW.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
function loadPlaywright() {
  for (const id of ["playwright", "@playwright/test"]) {
    try { return require(id); } catch { /* try next */ }
  }
  try {
    return createRequire(new URL("../../apps/api/package.json", import.meta.url))("@playwright/test");
  } catch {
    console.error("Playwright not found. Install it (npx playwright install chromium) or run from apps/api.");
    process.exit(2);
  }
}
const { chromium } = loadPlaywright();

const args = process.argv.slice(2);
const jsonIdx = args.indexOf("--json");
const jsonOut = jsonIdx >= 0 ? args[jsonIdx + 1] : null;
const BASE = (args.find((a, i) => !a.startsWith("--") && i !== jsonIdx + 1) ?? "http://localhost:8743").replace(/\/$/, "");

const ATHLETES = ["mv", "ds", "lr", "sm", "tl", "ap", "bg", "cf", "kv"];
const MACROS = [
  "bulgaro-6d", "coreano-5d", "coreano-6d", "chino-5d", "cubano-novicio-2d", "cubano-novicio-3d",
  "cubano-int-5d", "cubano-avanzado-5d", "cubano-competidor", "polaco-4d", "polaco-5d", "ruso-5d",
  "ucraniano-3d", "ucraniano-4d", "colombiano-5d", "hibrido-3d", "hibrido-4d", "hibrido-5d",
  "hibrido-block", "usa-school", "usa-principiante", "usa-intermedio", "usa-avanzado", "usa-master",
];

// Proper nouns / language names that are correct in an English UI even though they look Spanish.
const ALLOW = [
  /\bTom[aá]s\b/gi, /\bSof[ií]a\b/gi, /\bLuc[ií]a\b/gi,        // seeded athlete names (any case)
  /\bEspa[nñ]ol\b[^\n]*/gi, /\bPortugu[eê]s\b[^\n]*/gi,         // language picker labels
  /\bHoly Oly\b/gi,
];
// Whole-line tokens that are language-neutral (language-picker codes).
const ALLOW_LINE = /^(?:ES|EN|PT|AUTO)(?:-\w+)?$/i;

// Spanish function/domain words that should never appear in English copy (lower-case, whole word).
const ES_WORDS = [
  "de", "del", "la", "las", "los", "el", "para", "con", "sin", "por", "que", "una", "un", "y",
  "tu", "tus", "su", "sus", "es", "más", "muy", "según", "hoy", "ayer", "semana", "semanas", "día",
  "días", "mes", "meses", "atleta", "atletas", "entreno", "entrenamiento", "carga", "sueño", "fecha",
  "competencia", "plantel", "todos", "nivel", "bloque", "cuenta", "guía", "elegí", "tocá", "llevás",
  "seguidos", "bajo", "arranca", "lunes", "anclar", "cambio", "datos", "aún",
];
const ES_RE = new RegExp(`(^|[^\\p{L}])(${ES_WORDS.join("|")})(?=[^\\p{L}]|$)`, "u");
const ACCENT_RE = /[áéíóúñ¿¡ÁÉÍÓÚÑ]/;
// Raw catalog keys leaking to the screen (i18next renders the key when it is missing).
const RAW_KEY_RES = [
  /\b(?:common|coach|atleta|roster|macros|domain|charts|account|auth|legal):[A-Za-z]/,
  /\b[a-z][\w-]*(?:\.[\w-]+)+\.(?:title|body|topic|name|label|desc|character|headline|rationale|short|long|hint)\b/,
];

function classify(line) {
  if (ALLOW_LINE.test(line)) return null;
  let probe = line;
  for (const re of ALLOW) probe = probe.replace(re, "");
  if (RAW_KEY_RES.some((re) => re.test(probe))) return "raw-key";
  if (ACCENT_RE.test(probe) || /\d\s?[ºª]/.test(probe)) return "spanish"; // accents, "1º" ordinals
  if (ES_RE.test(probe.toLowerCase())) return "spanish";
  return null;
}

const findings = new Map(); // text -> { kind, routes:Set }
function record(kind, text, where) {
  const key = `${kind}\u0000${text}`;
  if (!findings.has(key)) findings.set(key, { kind, text, routes: new Set() });
  findings.get(key).routes.add(where);
}

async function scan(page, where) {
  await page.waitForTimeout(500);
  const { text, attrs } = await page.evaluate(() => {
    const attrs = [];
    for (const el of document.querySelectorAll("[placeholder],[title],[aria-label],img[alt]")) {
      for (const a of ["placeholder", "title", "aria-label", "alt"]) {
        const v = el.getAttribute(a);
        if (v && v.trim()) attrs.push(`${a}=${v.trim()}`);
      }
    }
    return { text: document.body.innerText, attrs };
  });
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const kind = classify(line);
    if (kind) record(kind, line, where);
  }
  for (const a of attrs) {
    const kind = classify(a.replace(/^[a-z-]+=/, ""));
    if (kind) record(`${kind} (attr)`, a, where);
  }
}

let currentRoute = "";
async function visit(page, path) {
  currentRoute = path;
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}lng=en`;
  await page.goto(url, { waitUntil: "networkidle" });
  await scan(page, path);
}

async function clickByName(page, name) {
  const btn = page.getByRole("button", { name, exact: true }).first();
  if (await btn.count()) { await btn.click().catch(() => {}); return true; }
  return false;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US" });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(`${currentRoute}: ${String(e)}`));

// Coach surface
await visit(page, "/coach");
await visit(page, "/coach/macros");
for (const id of MACROS) await visit(page, `/coach/macros/${id}`);
for (const id of ATHLETES) {
  await visit(page, `/coach/a/${id}`);
  if (await clickByName(page, "Monitor")) await scan(page, `/coach/a/${id} [Monitor]`);
  if (await clickByName(page, "Athlete")) await scan(page, `/coach/a/${id} [Athlete]`);
}
await visit(page, "/coach/competencias");
const compLinks = await page.$$eval('a[href*="/coach/competencias/"]', (as) => as.map((a) => new URL(a.href).pathname));
for (const p of [...new Set(compLinks)]) await visit(page, p);
for (const p of ["/coach/invitaciones", "/coach/cuenta", "/coach/suscripcion"]) await visit(page, p);

// Athlete surface
await visit(page, "/atleta");
const entrenoLinks = await page.$$eval('a[href*="/atleta/entreno/"]', (as) => as.map((a) => new URL(a.href).pathname));
for (const p of ["/atleta/progreso", "/atleta/cuenta"]) await visit(page, p);
for (const p of [...new Set(entrenoLinks)].slice(0, 3)) { await visit(page, p); await visit(page, `${p}/victoria`); }

// Shared / public
for (const p of ["/privacidad", "/terminos", "/login", "/this-route-does-not-exist"]) await visit(page, p);

await browser.close();

const rows = [...findings.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.text.localeCompare(b.text));
const byKind = rows.reduce((m, r) => ((m[r.kind] = (m[r.kind] ?? 0) + 1), m), {});
for (const r of rows) {
  const where = [...r.routes];
  console.log(`[${r.kind}] ${r.text.slice(0, 160)}\n    seen on ${where.length} route(s): ${where.slice(0, 4).join(", ")}${where.length > 4 ? ", …" : ""}`);
}
console.log(`\nSummary: ${rows.length} distinct leaking strings`, byKind, pageErrors.length ? `| page errors: ${pageErrors.length}` : "");
if (pageErrors.length) console.log(pageErrors.slice(0, 5).join("\n"));
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(rows.map((r) => ({ ...r, routes: [...r.routes] })), null, 2));
process.exit(rows.length ? 1 : 0);
