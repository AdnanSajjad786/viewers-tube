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

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const a = await access();
    if ("error" in a) return NextResponse.json({ error: a.error }, { status: a.status });
    const { id } = await params;
    const body = await request.json();
    if (typeof body.videoId !== "string" || !body.videoId) return NextResponse.json({ error: "Choose a video." }, { status: 400 });
    const playlist = await a.db.playlist.findFirst({ where: { id, userId: a.user.id }, select: { id: true } });
    if (!playlist) return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
    const video = await a.db.video.findFirst({
      where: { id: body.videoId, channel: { owner: { id: a.user.id } }, removedAt: null },
      select: { id: true }
    });
    if (!video) return NextResponse.json({ error: "Video not found in your channel." }, { status: 404 });
    const existing = await a.db.playlistItem.findUnique({ where: { playlistId_videoId: { playlistId: id, videoId: video.id } } });
    if (existing) return NextResponse.json({ item: existing });
    const count = await a.db.playlistItem.count({ where: { playlistId: id } });
    const item = await a.db.playlistItem.create({ data: { playlistId: id, videoId: video.id, position: count } });
    return NextResponse.json({ item }, { status: 201 });
  } catch (e) {
    console.error("[playlists] add item:", e);
    return NextResponse.json({ error: "Unable to add video." }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const a = await access();
    if ("error" in a) return NextResponse.json({ error: a.error }, { status: a.status });
    const { id } = await params;
    const body = await request.json();
    if (typeof body.videoId !== "string") return NextResponse.json({ error: "Video ID required." }, { status: 400 });
    const playlist = await a.db.playlist.findFirst({ where: { id, userId: a.user.id }, select: { id: true } });
    if (!playlist) return NextResponse.json({ error: "Playlist not found." }, { status: 404 });
    await a.db.playlistItem.deleteMany({ where: { playlistId: id, videoId: body.videoId } });
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("[playlists] remove item:", e);
    return NextResponse.json({ error: "Unable to remove video." }, { status: 500 });
  }
}
