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
    // i18n anti-hardcoded guard. SCOPED to surfaces that have been migrated and are literal-free,
    // so new hardcoded user-facing text in JSX is blocked there. This glob EXPANDS per phase
    // (Fase 1 adds auth/ + ui/charts, etc.); it is intentionally not global because the
    // un-migrated app still has inline Spanish. `jsx-text-only` flags visible text nodes only
    // (attributes/aria are handled as strings get extracted in their phase).
    files: ["apps/web/src/**/*.tsx"],
    // Test fixtures and non-localized reference/legal views are excluded from the literal guard.
    ignores: [
      "**/*.test.tsx",
      "**/*.test.ts",
      "apps/web/src/ui/Gallery.tsx",
      "apps/web/src/screens/legal/**/*.tsx",
    ],
    plugins: { i18next },
    rules: {
      // jsx-text-only catches visible text nodes; ignore non-letter glyphs (✓ ✗ — · → % S{w} etc.)
      // and the single-letter weekday/week markers that are deliberately language-neutral.
      "i18next/no-literal-string": [
        "error",
        { mode: "jsx-text-only", words: { exclude: ["^[^A-Za-zÀ-ÖØ-öø-ÿ]*$", "^[A-Z]$"] } },
      ],
    },
  },
);
