import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const userId = await currentUser();
    if (!userId) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const { id: playlistId } = await context.params;
    const body = await request.json();
    const videoId = typeof body.videoId === "string" ? body.videoId : "";
    if (!videoId) return NextResponse.json({ error: "Video ID required." }, { status: 400 });

    const playlist = await prisma.playlist.findFirst({ where: { id: playlistId, userId }, select: { id: true } });
    if (!playlist) return NextResponse.json({ error: "Playlist not found." }, { status: 404 });

    const video = await prisma.video.findFirst({
      where: { id: videoId, status: "READY", visibility: { in: ["PUBLIC", "UNLISTED"] }, removedAt: null },
      select: { id: true },
    });
    if (!video) return NextResponse.json({ error: "Video not available." }, { status: 404 });

    const lastItem = await prisma.playlistItem.findFirst({
      where: { playlistId },
      orderBy: { position: "desc" },
      select: { position: true },
    });

    const item = await prisma.playlistItem.upsert({
      where: { playlistId_videoId: { playlistId, videoId } },
      create: { playlistId, videoId, position: (lastItem?.position ?? -1) + 1 },
      update: {},
    });
    return NextResponse.json({ item }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Unable to add video to playlist." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  try {
    const userId = await currentUser();
    if (!userId) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const { id: playlistId } = await context.params;
    const videoId = new URL(request.url).searchParams.get("videoId");
    if (!videoId) return NextResponse.json({ error: "Video ID required." }, { status: 400 });

    const playlist = await prisma.playlist.findFirst({ where: { id: playlistId, userId }, select: { id: true } });
    if (!playlist) return NextResponse.json({ error: "Playlist not found." }, { status: 404 });

    await prisma.playlistItem.deleteMany({ where: { playlistId, videoId } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Unable to remove playlist item." }, { status: 500 });
  }
}
