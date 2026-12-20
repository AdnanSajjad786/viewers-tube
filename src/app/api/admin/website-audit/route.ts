import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import path from "node:path";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TARGETS = [
  "http://localhost:3001",
  "http://192.168.100.72:3001",
  "http://localhost:8787",
  "https://web.adnansajjadnew786.workers.dev"
];

async function adminAllowed() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return false;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true }
  });
  return user?.role === "ADMIN";
}

function localExecutionAllowed(request: NextRequest) {
  const host = request.headers.get("host");
  if (!host) return false;

  try {
    const parsed = new URL(`http://${host}`);
    return (
      parsed.port === "3001" &&
      ["localhost", "127.0.0.1", "192.168.100.72"].includes(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

function sameOriginRequest(request: NextRequest) {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (!host || !origin) return false;

  try {
    return new URL(origin).origin === new URL(`http://${host}`).origin;
  } catch {
    return false;
  }
}

async function executeLocal(action: string, target?: string) {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const run = promisify(execFile);
  const runner = path.join(process.cwd(), "scripts/website-audit-agent/server.mjs");
  const args = [runner, action];
  if (target) args.push(target);

  const timeout = action === "zap" ? 900000 : action === "siteone" ? 900000 : 600000;
  const result = await run(process.execPath, args, {
    cwd: process.cwd(),
    timeout,
    maxBuffer: 30 * 1024 * 1024,
    env: { ...process.env, CI: "1" }
  });

  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error("Audit runner returned an invalid response.");
  }
}

export async function GET(request: NextRequest) {
  if (!(await adminAllowed())) {
    return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  }

  if (!localExecutionAllowed(request)) {
    return NextResponse.json({
      service: "Viewers Tube Website Audit Centre",
      status: "local-only",
      message: "Audit tools run on the local computer. They are not executed by the Cloudflare Worker.",
      targets: TARGETS,
      reports: []
    });
  }

  try {
    return NextResponse.json(await executeLocal("status"), {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return NextResponse.json({
      error: `Local audit runner unavailable: ${String(error).slice(0, 800)}`
    }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!(await adminAllowed())) {
    return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  }

  if (!localExecutionAllowed(request) || !sameOriginRequest(request)) {
    return NextResponse.json({
      error: "Local audit execution requires an approved local website origin. Cloudflare Worker execution is intentionally disabled."
    }, { status: 501 });
  }

  const data = await request.json().catch(() => null);
  if (!data || !["siteone", "playwright", "lighthouse", "zap"].includes(data.action)) {
    return NextResponse.json({ error: "Select a valid audit tool." }, { status: 400 });
  }
  if (!TARGETS.includes(data.target)) {
    return NextResponse.json({ error: "Select one of the four approved website environments." }, { status: 400 });
  }

  try {
    const result = await executeLocal(data.action, data.target);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({
      error: `Audit execution failed: ${String(error).slice(0, 1200)}`
    }, { status: 500 });
  }
}
