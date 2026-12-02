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
  const delegates = {
    user: typeof db.user,
    userFindUnique: typeof db.user?.findUnique,
    playlist: typeof db.playlist,
    playlistFindMany: typeof db.playlist?.findMany,
    video: typeof db.video,
    videoFindMany: typeof db.video?.findMany,
  };
  if (
    typeof db.playlist?.findMany !== "function" ||
    typeof db.video?.findMany !== "function" ||
    typeof db.user?.findUnique !== "function"
  ) {
    throw new Error(`Prisma runtime delegate check: ${JSON.stringify(delegates)}`);
  }
  const user = await db.user.findUnique({
    where: { id: session.user.id }, select: { id: true, role: true }
  });
  if (!user || !["ADMIN", "CREATOR"].includes(user.role))
    return { error: "Admin or Creator access required.", status: 403 as const };
  return { db, user };
}

export async function GET() {
  try {
    const a = await access();
    if ("error" in a) return NextResponse.json({ error: a.error }, { status: a.status });
    const [playlists, videos] = await Promise.all([
      a.db.playlist.findMany({
        where: { userId: a.user.id },
        orderBy: { updatedAt: "desc" },
        include: {
          items: {
            orderBy: { position: "asc" },
            include: { video: { select: { id: true, title: true, thumbnailUrl: true, status: true, visibility: true } } }
          }
        }
      }),
      a.db.video.findMany({
        where: { channel: { owner: { id: a.user.id } }, removedAt: null },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: { id: true, title: true, thumbnailUrl: true, status: true, visibility: true }
      })
    ]);
    return NextResponse.json({ playlists, videos }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[playlists] GET:", e);
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({
      error: process.env.NODE_ENV !== "production" ? message : "Unable to load playlists.",
    }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }
}

export async function POST(request: Request) {
  try {
    const a = await access();
    if ("error" in a) return NextResponse.json({ error: a.error }, { status: a.status });
    const body = await request.json();
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const visibility = body.visibility === "PUBLIC" ? "PUBLIC" : "PRIVATE";
    if (!title || title.length > 100)
      return NextResponse.json({ error: "Playlist title must be 1–100 characters." }, { status: 400 });
    if (description.length > 1000)
      return NextResponse.json({ error: "Description is too long." }, { status: 400 });
    const playlist = await a.db.playlist.create({
      data: { userId: a.user.id, title, description: description || null, visibility }
    });
    return NextResponse.json({ playlist }, { status: 201 });
  } catch (e) {
    console.error("[playlists] POST:", e);
    return NextResponse.json({ error: "Unable to create playlist." }, { status: 500 });
  }
}
