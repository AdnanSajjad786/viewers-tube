import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { callLocalDiagnostics } from "@/lib/local-diagnostics-vpc";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin === request.nextUrl.origin; }
  catch { return false; }
}

async function admin(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) return false;
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
  return user?.role === "ADMIN";
}

function statusOf(error: unknown) {
  const value = error as { statusCode?: unknown };
  return typeof value?.statusCode === "number" && value.statusCode >= 400 && value.statusCode <= 599 ? value.statusCode : 502;
}

export async function GET(request: NextRequest) {
  try {
    if (!(await admin(request))) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    const result = await callLocalDiagnostics("/configuration", { action: "get" }, 45000);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Configuration recovery GET failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to inspect configuration snapshots." }, { status: statusOf(error) });
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return NextResponse.json({ error: "Same-origin request required." }, { status: 403 });
    if (!(await admin(request))) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    const body = await request.json() as { action?: string; confirmed?: boolean };
    if (body.action === "restore" && body.confirmed !== true) {
      return NextResponse.json({ error: "Explicit restore confirmation is required." }, { status: 400 });
    }
    if (!body.action || !["save", "auto-sync", "restore"].includes(body.action)) {
      return NextResponse.json({ error: "Unknown configuration action." }, { status: 400 });
    }
    const result = await callLocalDiagnostics("/configuration", body as Record<string, unknown>, 90000);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Configuration recovery action failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Configuration operation failed." }, { status: statusOf(error) });
  }
}
