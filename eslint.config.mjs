import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";
import storybook from "eslint-plugin-storybook";

export default [
  ...next,
  ...typescript,
  ...storybook.configs["flat/recommended"],
  {
    ignores: [".next/**", ".next-dev/**", "out/**", "build/**", "storybook-static/**", "next-env.d.ts"],
  },
  {
    // Surface React Compiler diagnostics without blocking existing effects in this upgrade.
    rules: {
      "react-hooks/immutability": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/static-components": "warn",
    },
  },
];
