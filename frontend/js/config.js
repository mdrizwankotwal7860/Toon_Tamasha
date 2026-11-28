/**
 * Centralized API & Media URL resolver for split Vercel (Frontend) + Render (Backend) deployment.
 * Zero hardcoded localhost URLs in production code.
 */

import { ENV_CONFIG } from "./env-config.js";

function normalizeBase(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

export function getApiBaseUrl() {
  const runtimeOverride =
    typeof window !== "undefined" && window.__TOON_CONFIG__?.API_BASE_URL
      ? window.__TOON_CONFIG__.API_BASE_URL
      : "";
  return normalizeBase(runtimeOverride || ENV_CONFIG.API_BASE_URL || "");
}

/**
 * Resolves a backend API path (e.g. "/api/cartoonize") against the configured Render backend URL.
 */
export function apiUrl(path) {
  const raw = String(path || "");
  if (/^https?:\/\//i.test(raw)) return raw;
  const normalized = raw.startsWith("/") ? raw : `/${raw}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}

/**
 * Resolves audio/image asset URLs:
 * - Static Vercel assets ("/assets/...") stay on Vercel CDN directly.
 * - Backend-generated/persisted URLs ("/api/...") route to the Render backend URL.
 * - External S3/R2 HTTPS URLs and data:/blob: URLs pass through unchanged.
 */
export function resolveMediaUrl(url) {
  const raw = String(url || "");
  if (!raw || /^(https?:|data:|blob:)/i.test(raw)) return raw;
  if (raw.startsWith("/api/")) {
    return apiUrl(raw);
  }
  return raw;
}

if (typeof window !== "undefined") {
  const host = window.location?.hostname || "";
  if (host.endsWith(".vercel.app") && !getApiBaseUrl()) {
    console.warn(
      "[TOON TAMASHA] Deployed on Vercel without API_BASE_URL configured; /api requests require API_BASE_URL set to your Render backend URL."
    );
  }
}
