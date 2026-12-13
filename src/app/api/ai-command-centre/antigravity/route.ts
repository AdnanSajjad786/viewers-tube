import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BRIDGE = "http://127.0.0.1:8092";
const TOKEN_FILE = join(homedir(), ".config/viewers-tube/acp-bridge.token");
const ALLOWED_ORIGINS = new Set([
  "http://localhost:3001",
  "http://127.0.0.1:3001",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
  "https://web.adnansajjadnew786.workers.dev",
]);

async function currentAdminId(): Promise<string | null> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session?.user?.id) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true },
  });

  return user?.role === "ADMIN" ? user.id : null;
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store, private" },
  });
}

function allowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return Boolean(origin && ALLOWED_ORIGINS.has(origin));
}

async function bridgeToken(): Promise<string> {
  const info = await stat(TOKEN_FILE);
  if ((info.mode & 0o077) !== 0) {
    throw new Error("ACP token file permissions must be 600 or stricter.");
  }

  const token = (await readFile(TOKEN_FILE, "utf8")).trim();
  if (token.length < 32) throw new Error("ACP bridge token is invalid.");
  return token;
}

async function bridgeRequest(
  path: string,
  method: "GET" | "POST",
  body?: Record<string, unknown>,
  timeout = 8000,
) {
  const token = await bridgeToken();
  const response = await fetch(`${BRIDGE}${path}`, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    result = { error: "ACP bridge returned an invalid response." };
  }

  return json(result, response.status);
}

export async function GET(request: Request) {
  const adminId = await currentAdminId();
  if (!adminId) return json({ error: "Administrator access required." }, 403);

  const url = new URL(request.url);
  const view = url.searchParams.get("view");

  if (view !== null && view !== "events") {
    return json({ error: "Unsupported view." }, 400);
  }

  try {
    return await bridgeRequest(
      view === "events" ? "/v1/events" : "/health",
      "GET",
      undefined,
      8000,
    );
  } catch {
    return json({ error: "Local Antigravity bridge is unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  const adminId = await currentAdminId();
  if (!adminId) return json({ error: "Administrator access required." }, 403);

  if (!allowedOrigin(request)) {
    return json({ error: "Allowed application origin required." }, 403);
  }

  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return json({ error: "JSON content type required." }, 415);
  }

  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 16 * 1024) {
      return json({ error: "Request body too large." }, 413);
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return json({ error: "Invalid JSON request." }, 400);
    }

    switch (body.action) {
      case "session":
        return await bridgeRequest("/v1/session", "POST", {}, 50000);

      case "prompt": {
        if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 12000) {
          return json({ error: "A prompt of 1–12000 characters is required." }, 400);
        }
        return await bridgeRequest("/v1/prompt", "POST", {
          text: body.text.trim(),
        }, 50000);
      }

      case "stop":
        return await bridgeRequest("/v1/stop", "POST", {}, 10000);

      default:
        return json({ error: "Unsupported Antigravity action." }, 400);
    }
  } catch {
    return json({ error: "Local Antigravity bridge request failed or timed out." }, 503);
  }
}
