import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { getPrismaClient } from "@/lib/prisma";

async function access() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return { error: "Sign in required.", status: 401 as const };
  if (!(await isEligibleStudioUserById(session.user.id)))
    return { error: "Creator account is not eligible.", status: 403 as const };
  const db = await getPrismaClient();
  const user = await db.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true } });
  if (!user || !["ADMIN", "CREATOR"].includes(user.role))
    return { error: "Admin or Creator access required.", status: 403 as const };
  return { db, user };
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const a = await access();
    if ("error" in a) return NextResponse.json({ error: a.error }, { status: a.status });
    const { id } = await params;
    const body = await request.json();
    const data: { title?: string; description?: string | null; visibility?: string } = {};
    if (typeof body.title === "string") {
      const title = body.title.trim();
      if (!title || title.length > 100) return NextResponse.json({ error: "Title must be 1–100 characters." }, { status: 400 });
      data.title = title;
    }
    if (typeof body.description === "string") {
      if (body.description.length > 1000) return NextResponse.json({ error: "Description is too long." }, { status: 400 });
      data.description = body.description.trim() || null;
    }
    if (body.visibility === "PUBLIC" || body.visibility === "PRIVATE") data.visibility = body.visibility;
    const result = await a.db.playlist.updateMany({ where: { id, userId: a.user.id }, data });
    if (!result.count) return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
    const playlist = await a.db.playlist.findFirst({ where: { id, userId: a.user.id } });
    return NextResponse.json({ playlist });
  } catch (e) {
    console.error("[playlists] PATCH:", e);
    return NextResponse.json({ error: "Unable to update playlist." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const a = await access();
    if ("error" in a) return NextResponse.json({ error: a.error }, { status: a.status });
    const { id } = await params;
    const result = await a.db.playlist.deleteMany({ where: { id, userId: a.user.id } });
    if (!result.count) return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("[playlists] DELETE:", e);
    return NextResponse.json({ error: "Unable to delete playlist." }, { status: 500 });
  }
}
