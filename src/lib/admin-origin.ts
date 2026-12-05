import type { NextRequest } from "next/server";

const APPROVED_ORIGINS = new Set([
  "http://localhost:3001",
  "http://localhost:8787",
  "https://web.adnansajjadnew786.workers.dev",
]);

/**
 * Accept only approved public origins that match the incoming Host header.
 * The exact allowlist also enforces the expected protocol.
 */
export function isAllowedAdminOrigin(request: NextRequest): boolean {
  const rawOrigin = request.headers.get("origin");
  const rawHost = request.headers.get("host");

  if (!rawOrigin || rawOrigin === "null" || !rawHost) return false;

  try {
    const origin = new URL(rawOrigin);

    if (
      origin.origin !== rawOrigin ||
      !APPROVED_ORIGINS.has(origin.origin)
    ) {
      return false;
    }

    return rawHost.trim().toLowerCase() === origin.host.toLowerCase();
  } catch {
    return false;
  }
}
