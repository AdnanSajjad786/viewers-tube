import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Next.js and deployment build output:
    ".next/**",
    ".open-next/**",
    ".wrangler/**",
    "out/**",
    "build/**",
    "dist/**",
    "coverage/**",

    // Generated Prisma and Cloudflare type files:
    "src/generated/**",
    "cloudflare-env.d.ts",
    "next-env.d.ts",

    // Dependencies and archived project snapshots:
    "node_modules/**",
    "backups/**",
  ]),
]);

export default eslintConfig;
