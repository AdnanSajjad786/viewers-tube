import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function currentUser() {
  const s = await auth.api.getSession({ headers: await headers() });
  return s?.user?.id ?? null;
}
const fields = {
  creatorDefaultVisibility: true,
  creatorDefaultLanguage: true,
  creatorCommentsEnabled: true,
  notifyUploadStatus: true,
  notifyLiveEvents: true,
  notifyPublishing: true,
} as const;

export async function GET() {
  try {
    const id = await currentUser();
    if (!id) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    const settings = await prisma.user.findUnique({
      where: { id }, select: fields,
    });
    return NextResponse.json(settings, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[studio-settings] GET:", e);
    return NextResponse.json({ error: "Unable to load settings." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const id = await currentUser();
    if (!id) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid settings." }, { status: 400 });

    const data: Record<string, string | boolean> = {};
    if (typeof body.creatorDefaultVisibility === "string" &&
        ["PUBLIC", "PRIVATE", "UNLISTED"].includes(body.creatorDefaultVisibility))
      data.creatorDefaultVisibility = body.creatorDefaultVisibility;
    if (typeof body.creatorDefaultLanguage === "string" &&
        /^[a-zA-Z-]{2,12}$/.test(body.creatorDefaultLanguage))
      data.creatorDefaultLanguage = body.creatorDefaultLanguage;
    for (const key of ["creatorCommentsEnabled", "notifyUploadStatus", "notifyLiveEvents", "notifyPublishing"] as const) {
      if (typeof body[key] === "boolean") data[key] = body[key];
    }
    if (!Object.keys(data).length) return NextResponse.json({ error: "No valid settings supplied." }, { status: 400 });
    const settings = await prisma.user.update({ where: { id }, data, select: fields });
    return NextResponse.json({ success: true, settings });
  } catch (e) {
    console.error("[studio-settings] PATCH:", e);
    return NextResponse.json({ error: "Unable to save settings." }, { status: 500 });
  }
}
