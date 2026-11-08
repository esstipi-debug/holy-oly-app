# English demo — complete i18n coverage (plan)

> **Date:** 2026-11-08 · **Workflow:** planned first, then executed task by task (one commit each)
> **Branch:** `claude/tender-wright-erc5ys` · **Base:** `main@2d165d5`

## Goal

The standalone demo (front-end only, `LocalRepository`, no API) must read **100% in English** when
the UI language is English: no raw catalog keys, no Spanish leftovers. The demo is going to be
shown to English-speaking hiring managers, so the coach and athlete surfaces, the demo guide and
the seeded example data all count. Spanish (`es-419` base, `es-AR` voseo overlay) and `pt-BR`
must keep working exactly as today, and regressions must be blocked by tests and lint.

## Context — why there are leaks if the i18n migration is "done"

The i18n migration (phases 1–6, `docs/i18n/HANDOFF-2026-06-27-i18n-fase2.md`, commits #63–#78)
finished on 2026-06-27 and the catalogs are at parity (`en` and `pt-BR` mirror `es-419` key for
key, enforced by `apps/web/src/i18n/locales/parity.test.ts`). What leaks now is what the parity
test cannot see:

1. **Dynamic keys with no catalog entry.** 4 of the 17 wellness tips in
   `packages/core/src/data/wellnessTips.ts` were added after phase 5a and have no
   `domain:tip.{id}.*` entries in *any* locale → the athlete "Today" screen renders
   `tip.energia-cafeina-timing.title`.
2. **Hardcoded copy** added after the migration or missed by it. The ESLint guard
   (`i18next/no-literal-string`) only covers a hand-picked list of files (`eslint.config.js`).
3. **Helpers that build strings in Spanish** (template literals, label maps, weekday arrays) —
   invisible to the `jsx-text-only` lint rule.
4. **Core data rendered raw** instead of through the domain projection (`macro.name`,
   `macro.duration`, school/source descriptions) or movement names rendered without the
   movement-language resolver (`resolveMovementLang`, "auto" → English for an English UI).
5. **Demo seed copy** in `apps/web/src/data/seeds.ts` (sales hints, `metodo` labels, competition
   names, Spanish ordinals like `1º`).
6. **Static metadata** (`apps/web/index.html` `lang="es"` + Spanish description,
   `apps/web/public/manifest.webmanifest` description) — what a link preview shows.

## Baseline (2026-11-08, before any change)

- `pnpm -r typecheck` ✓ · `pnpm lint` ✓ · core tests 494/494 ✓ · web tests 598/598 ✓.
- Leak scan (`scripts/i18n/scan-english-leaks.mjs`): **111 distinct leaking strings**
  (2 raw keys, 91 Spanish text nodes, 18 Spanish attributes). Biggest clusters:
  - `/atleta/progreso` (~38): signal/heat helpers ("HRV vs tu normal", "— tocá un día",
    "Sin entrenos registrados en esta ventana", "mié", "PICO DE LA FASE", "MARGEN AL LÍMITE").
  - `/coach/macros/:id` (~35): movement names in Spanish ("Arranque de potencia", "Envión",
    "Buenos días", "Hiperextensión", "Cargada de potencia + Sent. frontal (1+2)") and
    school/source descriptions ("Escuela coreana — …", "Método Urrutia — …").
  - `/coach` roster (~10): the 8 demo-guide hints (`ROSTER_HINTS`), macro labels
    ("BÚLGARO 6D · 82 KG", "HÍBRIDO 5D").
  - Drill-down athlete preview (~12): raw tip keys, "ATENCIÓN", "LLEVÁS 5 DÍAS MUY CANSADA" +
    body, cycle phases ("Lútea", "Menstruación"), `aria-label="Atención"`.
  - `/coach/macros` (~9): durations ("12 semanas"), "Cuban · técnico".
  - Drill-down header (~9): "Ruso 5D · 16 semanas", "Fatiga bajo 5 días seguidos · readiness amber."
- Known non-i18n issue (out of scope, note only): `/login` in the standalone build throws
  `Unexpected token '<' … is not valid JSON` (an API fetch gets the SPA HTML). Not on the demo path.

## Out of scope

- `apps/landing` (Astro landing + blog) — separate effort.
- `apps/api` server messages — the standalone demo never calls the API.
- Legal prose (`screens/legal/privacyContent*.tsx`, `termsContent*.tsx`): Spanish is the binding
  version and the English prose already exists. Do not touch.
- Personal names in the seed (proper nouns).

## Non-negotiable rules

From `docs/domain/HOLY-OLY-DOMAIN.md` and `docs/i18n/i18n-audit-2026-06-27.md`:

- **Core never calls i18next.** Core returns data + ids; web projects `id → t("domain:…")`.
  Do not break the `recipesAll.test.ts` snapshot.
- **Never translate persisted ids/keys**: movement/complex/macro ids, `phaseKey`, wellness item
  field keys used as data (e.g. `Fatiga`, `Sueño`, `Estrés` keys in seeds). Translate the label at
  render time, never the key.
- **Every new key goes to `es-419`, `en` and `pt-BR`** (the parity test enforces it). `es-419` is
  neutral "tú". Voseo variants (tocá, llevás, elegí, venís, te mantenés, mirá, frenás) go **only**
  in the `es-AR` overlay — and every `es-AR` key must exist in `es-419`.
- Counts use **ICU plurals** (`{count, plural, one {# week} other {# weeks}}`); dates, weekdays,
  numbers and ordinals use **Intl with the active locale** (reuse the phase-5e helpers; grep
  `Intl.` / `formatDate` / `useLocale` under `apps/web/src`).
- **Translation only — no behavior changes.** Do not change which numbers are shown, thresholds,
  colors, or logic. The athlete never sees RPE or the ACWR ratio. Discs only via `Disc.tsx`;
  `kg` is a fixed unit.
- Content guard: never write "Huberman" anywhere; never "RPE" in athlete copy.
- English terminology (weightlifting coaches' usage): Snatch, Clean & Jerk, Power snatch,
  Power clean, Back squat, Front squat, Jerk dip, Good morning, Hyperextension, Pull(s);
  phases Hypertrophy / Base strength / Strength–Power / Peaking / Taper; macrocycle, mesocycle,
  readiness; cycle phases Menstruation / Follicular / Ovulation / Luteal; schools Bulgarian,
  Russian, Chinese, Cuban, Polish, Ukrainian, Colombian, Korean, Hybrid, USA. Reuse the terms
  already in `apps/web/src/i18n/locales/en/*.json` for consistency.
- Keep the existing namespaces (`common`, `coach`, `atleta`, `roster`, `macros`, `domain`,
  `charts`, `account`, `auth`, `legal`); only add a new one if nothing fits.

## Tasks (one commit each, in order)

### T1 — Missing wellness-tip catalog entries + coverage test
1. Add `domain:tip.{id}.{topic,title,body}` for `sueno-hora-fija`, `sueno-cafeina-tarde`,
   `sueno-luz-manana`, `energia-cafeina-timing` in `es-419` (take the Spanish from
   `packages/core/src/data/wellnessTips.ts`, neutral tú), `en`, `pt-BR` (`es-AR` only if voseo).
   Mirror the structure of the 13 existing tips exactly.
2. Add `apps/web/src/i18n/domainCoverage.test.ts`: for every dynamic `domain:` projection used in
   `apps/web/src` (grep `` t(`domain: `` — at least tips, schools, macros, phases, wellness items,
   readiness, Prilepin), iterate the core source arrays and assert the `es-419` catalog has each
   key (parity then covers `en`/`pt-BR`). This test must fail on the old catalogs.

### T2 — Core data rendered raw → domain projection / movement resolver
- Find every render of `macro.name`, `macro.duration`, `macro.desc`, `macro.bestFor`, school or
  source descriptions, `phase.name`/`phase.focus`, and movement/complex names that bypasses the
  domain projection or the movement display builder. Route them through the existing helpers
  (see how phase 5c projects macros; movement names must honor `resolveMovementLang`).
- Known: macro list durations; drill-down header `"{metodo} · {duration}"`; macro detail
  typical-week / template-map movement and complex names; school/source descriptions; roster
  mini-card macro label; "Búlgaro 6D" on the athlete progress screen.
- If a field has no catalog entry, add keys per macro/school id — or derive it (e.g. duration
  from the phase profile weeks with an ICU plural) instead of rendering the Spanish string.

### T3 — Hardcoded copy in components and helpers
- JSX text flagged by `no-literal-string` across `apps/web/src/**/*.tsx` (legal prose excluded):
  `screens/atleta/crear/CrearCicloSheet.tsx` (7), `screens/atleta/RecorridoCard.tsx` (3),
  `screens/coach/SuscripcionScreen.tsx` (2), `screens/atleta/CuentaMin.tsx` (1),
  `screens/atleta/hoy/AtencionBlock.tsx` (1), `screens/coach/macros/CuentaCoach.tsx` (1),
  `ui/DemoBanner.tsx` (1).
- Strings built outside JSX (not caught by the lint rule) — inspect each, ignore comments:
  `screens/atleta/progreso/{signalData.ts,heatSpecs.ts,SignalHeat.tsx}`,
  `screens/atleta/hoy/AtencionBlock.tsx` (`FACTOR` map, "Atención" eyebrow/aria),
  `screens/coach/Drilldown.tsx` (risk line `` `${ITEM_SHORT[…]} bajo ${days} días seguidos` ``),
  `screens/coach/atletas/AtletaMiniCard.tsx` (item labels), `screens/atleta/ciclo/cycleView.ts`
  (cycle phase names), `screens/coach/macros/{macroFilter.ts,composition.ts,coachPrefs.ts}`,
  `screens/coach/sessions/SessionsSection.tsx`, `screens/coach/MedalSheet.tsx` (medals,
  ordinals), `screens/atleta/entreno/{VictoriaScreen.tsx,WorkSetsSection.tsx,SessionAccordion.tsx}`,
  `screens/atleta/entreno/celebracion/Celebracion.tsx`, `screens/atleta/hoy/PhaseTrack.tsx`,
  `screens/atleta/PlanMapSection.tsx`, `screens/atleta/EntrenoScreen.tsx`,
  `ui/charts/{PlanHeatMap.tsx,weekSignals.ts,planDates.ts,WellnessChart.tsx}`,
  `screens/coach/rm/RmSection.tsx`, `screens/coach/macros/{MacroTypicalWeek.tsx,MacroTemplateMap.tsx,MacroDetail.tsx,MacroCard.tsx,AssignSheet.tsx}`,
  `screens/coach/calendar/PlanCalendar.tsx`, `screens/coach/AtletaPreview.tsx`,
  `data/LocalMeClient.ts`.
- Re-find candidates with:
  `grep -rnE "[\"'\`][^\"'\`]*[áéíóúñ¿¡][^\"'\`]*[\"'\`]" apps/web/src --include=*.ts --include=*.tsx | grep -vE "\.test\.|/locales/|screens/legal/"`
- Weekday abbreviations ("mié") → `Intl.DateTimeFormat(locale, { weekday: "short" })`.

### T4 — Demo seed copy
- `ROSTER_HINTS` (`apps/web/src/data/seeds.ts`) → catalog keys (e.g. `roster:demoHint.{athleteId}`)
  rendered with `t()` in `DemoSalesStrip`.
- `metodo` labels → derive from `macroId` through the domain projection (drop the Spanish
  duplicate if nothing else reads it).
- Competition names ("Nacional", "Nacional Absoluto", "Apertura Regional", "Metropolitano",
  "Apertura") and placings ("1º") in the seed: placings via an ordinal helper at render
  (`Intl.PluralRules(locale, { type: "ordinal" })`). For names, prefer seeding locale-aware names
  at seed time (the "Reset demo" button re-seeds in the active language) **only if** it does not
  touch real-data paths; otherwise store demo-only keys resolved at render. Document the choice in
  the commit message.
- Seeded alerts/notes (e.g. "Fatiga bajo 5 días seguidos · readiness amber.") → trace where they
  are produced and translate at render.

### T5 — Static metadata + English-by-default demo build
- Add a `demo-en` Vite mode (`apps/web/.env.demo-en` with `VITE_DEFAULT_LANG=en`) and a
  `build:demo-en` script in `apps/web/package.json`. In that mode, when there is no `?lng=` and no
  stored choice, the UI starts in English instead of following the browser language; `index.html`
  and the manifest get an English title/description and `lang="en"` (Vite `%VITE_*%` HTML env
  replacement or a small `transformIndexHtml` plugin). Default builds stay exactly as today.

### T6 — Lock it in
- Widen the `i18next/no-literal-string` (`jsx-text-only`) block in `eslint.config.js` from the
  hand-picked file list to `apps/web/src/**/*.tsx`, ignoring tests, `screens/legal/*Content*.tsx`
  and `ui/Gallery.tsx` (dev-only gallery). `pnpm lint` must pass.
- Keep `scripts/i18n/scan-english-leaks.mjs`; extend its allowlist only for genuine proper nouns
  (comment each entry).

## Definition of done

1. `node scripts/i18n/scan-english-leaks.mjs` → **0 findings** against a fresh standalone build:
   ```bash
   pnpm --filter @holy-oly/web build
   pkill -f "vite preview --port 8743"; (cd apps/web && nohup npx vite preview --port 8743 --strictPort >/dev/null 2>&1 &)
   node scripts/i18n/scan-english-leaks.mjs
   ```
   (Restart the preview after every build — it does not pick up new hashed assets.)
2. `pnpm -r typecheck`, `pnpm lint`, `pnpm --filter @holy-oly/core test`,
   `pnpm --filter @holy-oly/web test` all green. No test deleted or skipped; a snapshot may change
   only if the change is translation-only, and the commit says so.
3. No regression in other languages: spot-check `?lng=es-419`, `?lng=es-AR` (voseo intact) and
   `?lng=pt-BR` on `/coach`, `/coach/a/mv`, `/coach/macros/ruso-5d`, `/atleta`, `/atleta/progreso`.
4. `pnpm --filter @holy-oly/web build` and `pnpm --filter @holy-oly/web build:demo-en` succeed.
