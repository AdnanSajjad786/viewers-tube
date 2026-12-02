import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ ignored: true }, { status: 200 });

    const body = await request.json().catch(() => null);
    const videoId = typeof body?.videoId === "string" ? body.videoId : "";
    const sessionKey = typeof body?.sessionKey === "string" ? body.sessionKey : "";
    const seconds = Number(body?.watchedSeconds);
    if (!videoId || !/^[a-zA-Z0-9_-]{12,100}$/.test(sessionKey) ||
        !Number.isInteger(seconds) || seconds < 1 || seconds > 30)
      return NextResponse.json({ error: "Invalid playback event." }, { status: 400 });

    const video = await prisma.video.findFirst({
      where: { id: videoId, status: "READY", visibility: "PUBLIC" },
      select: { id: true, channel: { select: { userId: true } } },
    });
    if (!video || video.channel.userId === userId)
      return NextResponse.json({ ignored: true });

    await prisma.videoPlaybackEvent.upsert({
      where: { userId_videoId_sessionKey: { userId, videoId, sessionKey } },
      create: { userId, videoId, sessionKey, watchedSeconds: seconds },
      update: { watchedSeconds: { increment: seconds } },
    });
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("[playback-events] POST:", e);
    return NextResponse.json({ error: "Unable to record playback." }, { status: 500 });
  }
}
