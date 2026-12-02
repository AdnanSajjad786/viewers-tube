import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

export async function GET() {
  try {
    const userId = await currentUser();
    if (!userId) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const playlists = await prisma.playlist.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { items: true } } },
    });
    return NextResponse.json({ playlists });
  } catch {
    return NextResponse.json({ error: "Unable to load playlists." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await currentUser();
    if (!userId) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = await request.json();
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 100) {
      return NextResponse.json({ error: "Playlist title must be 1–100 characters." }, { status: 400 });
    }

    const playlist = await prisma.playlist.create({
      data: { userId, title, visibility: "PRIVATE" },
    });
    return NextResponse.json({ playlist }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Unable to create playlist." }, { status: 500 });
  }
}
