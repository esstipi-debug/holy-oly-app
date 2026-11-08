import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import i18next from "eslint-plugin-i18next";

// Minimal flat config: TypeScript parsing + the React hooks rules ECC mandates.
// A broader rule set (typescript-eslint recommended, a11y, etc.) is deferred to a
// later quality/hardening pass to avoid a large triage in Fase 0.
export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "_mockup/**",
      "**/*.config.{js,ts}",
      "**/coverage/**",
    ],
  },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    // i18n anti-hardcoded guard — covers ALL web TSX. `jsx-text-only` flags visible text nodes only
    // (attributes/aria and strings built in helpers are covered by the browser scan
    // scripts/i18n/scan-english-leaks.mjs and the unit tests in apps/web/src/i18n). Excluded:
    //  - tests (placeholder literals),
    //  - the legal prose (screens/legal/*Content*.tsx: long-form es/en documents, Spanish is the
    //    binding version — they are per-language content, not catalog strings),
    //  - ui/Gallery.tsx (dev-only component gallery, not shipped UI copy).
    files: ["apps/web/src/**/*.tsx"],
    // Test fixtures legitimately render placeholder literals (<div>LANDING</div>) — not user copy.
    ignores: [
      "**/*.test.tsx",
      "**/*.test.ts",
      "apps/web/src/screens/legal/*Content*.tsx",
      "apps/web/src/ui/Gallery.tsx",
    ],
    plugins: { i18next },
    rules: {
      // jsx-text-only catches visible text nodes; ignore non-letter glyphs (✓ ✗ — · → % S{w} etc.)
      // and the single-letter weekday/week markers that are deliberately language-neutral.
      "i18next/no-literal-string": [
        "error",
        { mode: "jsx-text-only", words: { exclude: ["^[^\\p{L}]*$", "^[A-Z]$"] } },
      ],
    },
  },
);
