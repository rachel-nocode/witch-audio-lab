import { nextJsConfig } from "@repo/eslint-config/next-js";

/** @type {import("eslint").Linter.Config[]} */
export default [
  // Plugin builds copied in by scripts/copy-plugins.mjs.
  {
    ignores: [
      "public/practice-room/**",
      "public/found/**",
      "public/veritas-8/**",
      "public/hex-pad/**",
      "public/ghost-choir/**",
      "public/sigil-booth/**",
      "public/witch-audio/**",
    ],
  },
  ...nextJsConfig,
];
