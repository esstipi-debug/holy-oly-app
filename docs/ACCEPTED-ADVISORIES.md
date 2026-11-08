# Accepted dependency advisories

The CI job **dependency audit** runs `pnpm audit --audit-level=high` and fails the build on any
high/critical advisory. The advisories below are listed in `pnpm.auditConfig.ignoreGhsas`
(root `package.json`) because the only fix is a major upgrade that deserves its own PR, and
because we checked that, in this codebase, they are not reachable — **except zod, which is a
runtime-exposed accepted risk** (see its row).

Every entry has an exit plan. When the plan lands, delete the GHSA from `ignoreGhsas` and its row
here. Re-check this list whenever Dependabot's vitest / prisma / zod PRs or an Astro major land.

_Last reviewed: 2026-11-08._

| GHSA | Package · severity | Why it does not apply here | Exit plan |
|------|--------------------|----------------------------|-----------|
| GHSA-26w7-cxv4-gfx2 | astro · **critical** — RCE through AVIF image optimization | Needs Astro to optimize an **untrusted** AVIF. `apps/landing` contains no images and uses no `astro:assets` / `<Image>`; it is a static build (`astro build`, no adapter). | astro ≥ 7.2.8 (major) |
| GHSA-2pvr-wf23-7pc7 | astro · high — Host-header SSRF in prerendered error pages | SSR-only. The landing is static output; nothing runs at request time. | astro major |
| GHSA-8hv8-536x-4wqp | astro · high — reflected XSS via slot name | SSR-only and needs `client:*` directives. The landing is static and uses none. | astro major |
| GHSA-f88m-g3jw-g9cj · GHSA-rgj7-g3m4-5g8c · GHSA-wq5f-xc86-pv6w | sharp · high — libvips / libheif / librsvg | Affects "processing untrusted input". `sharp` only runs through Astro's image service at build time, and the landing has no images. | sharp ≥ 0.35.5 arrives with the astro major |
| GHSA-ggr8-5vv4-36mx | deepmerge-ts · high — stack exhaustion on recursive object graphs | Transitive of the Prisma CLI (`@prisma/config`); it merges the project's own config at deploy time. No attacker-controlled input reaches it. | prisma 7 (Dependabot PR on `@prisma/client`) |
| GHSA-5gmw-xhrv-c9v3 · GHSA-85c8-ppgw-ccpr | tinypool · **critical** — prototype-pollution gadget → RCE | Test runner only (vitest 3's worker pool); never shipped. Exploiting it needs something else to pollute `Object.prototype` inside the test process, and CI already executes this repo's code. | vitest 4 (Dependabot PR) |
| GHSA-mrhx-c7xc-m3w5 | zod · high — memory exhaustion validating very large arrays | **Runtime-exposed; accepted risk, not "unreachable".** Fixed only in zod ≥ 4.6.6; there is no 3.x patch. We run zod 3.25.76 (v3 API). The advisory text describes the v4 `$ZodArray` code, but the stated range is `< 4.6.6` and v3 also collects one issue per failing element, so **we do not claim v3 is immune**. Impact is bounded by Fastify's `bodyLimit` (256 KiB) and `requestTimeout` (15 s) in `apps/api/src/server.ts`. | Migrate core + api to zod ≥ 4.6.6 (Dependabot's zod PR targets 4.4.3, which is still vulnerable). Optionally add `.max()` to request-array schemas meanwhile. |
| GHSA-5xrq-8626-4rwp | _(pre-existing)_ | Added on 2026-06-15 inside the merge of an unrelated UI PR; **no rationale was recorded**. Left unchanged. | Revisit: identify the advisory and either document or remove it. |

## Version floors (`pnpm.overrides`)

pnpm only moves a transitive dependency when the whole tree is re-resolved, so these in-range
fixes are pinned as floors **capped at the same major** (unlike `pnpm audit --fix`, which writes
`>=` and can jump majors): `js-yaml ^4.3.2`, `svgo ^4.1.0`, `devalue ^5.9.3`, `smol-toml ^1.9.0`,
`brace-expansion ^5.0.12`, `browserslist ^4.28.7`, `vite ^6.4.4` (vitest's nested copy) and
`@astrojs/sitemap>zod ^4.6.6`. Each selector matches only versions below the floor, so it becomes
a no-op once the parent ships a patched range; remove it then.
