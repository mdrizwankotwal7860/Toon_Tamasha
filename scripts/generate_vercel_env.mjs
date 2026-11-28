/**
 * Generates frontend/js/env-config.js during Vercel build from environment variables.
 * Never embeds secrets or localhost fallbacks into the static frontend bundle.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outPath = path.join(rootDir, "frontend", "js", "env-config.js");

const rawApiBase =
  process.env.API_BASE_URL ||
  process.env.VITE_API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.TOON_TAMASHA_API_URL ||
  "";

const apiBase = String(rawApiBase).trim().replace(/\/+$/, "");

if (process.env.VERCEL === "1" && !apiBase) {
  console.warn(
    "[generate_vercel_env] WARNING: API_BASE_URL is not set in Vercel environment variables."
  );
}

const content = `/**
 * Auto-generated environment config for TOON TAMASHA frontend.
 * Generated at build time by scripts/generate_vercel_env.mjs.
 */
export const ENV_CONFIG = Object.freeze({
  API_BASE_URL: ${JSON.stringify(apiBase)},
});
`;

fs.writeFileSync(outPath, content, "utf8");
console.log(`[generate_vercel_env] Wrote env-config.js (API_BASE_URL=${apiBase ? apiBase : "<same-origin>"})`);
