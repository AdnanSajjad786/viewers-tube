import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPrismaClient } from "@/lib/prisma";
import { isEligibleStudioUserById } from "@/lib/creator-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    }

    const userId = session.user.id;
    if (!(await isEligibleStudioUserById(userId))) {
      return NextResponse.json({ error: "Studio access required." }, { status: 403 });
    }

    const db = await getPrismaClient();
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user || !["ADMIN", "CREATOR"].includes(user.role)) {
      return NextResponse.json({ error: "Studio access required." }, { status: 403 });
    }

    const isAdmin = user.role === "ADMIN";

    if (typeof db.video?.findMany !== "function") {
      throw new Error("Video database service is unavailable.");
    }

    const videos = await db.video.findMany({
      where: isAdmin ? {} : { channel: { userId } },
      select: {
        id: true,
        title: true,
        visibility: true,
        isShort: true,
        status: true,
        createdAt: true,
        _count: {
          select: {
            likes: { where: { reaction: "LIKE" } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const ids = videos.map((video) => video.id);
    const playbackAvailable =
      typeof db.videoPlaybackEvent?.findMany === "function";

    const events = ids.length && playbackAvailable
      ? await db.videoPlaybackEvent.findMany({
          where: { videoId: { in: ids } },
          select: { videoId: true, watchedSeconds: true, startedAt: true },
        })
      : [];

    const byVideo = new Map<string, { views: number; seconds: number }>();

    for (const event of events) {
      const current = byVideo.get(event.videoId) || { views: 0, seconds: 0 };
      current.views += 1;
      current.seconds += event.watchedSeconds;
      byVideo.set(event.videoId, current);
    }

    const rows = videos.map((video) => ({
      id: video.id,
      title: video.title,
      visibility: video.visibility,
      isShort: video.isShort,
      status: video.status,
      createdAt: video.createdAt,
      views: byVideo.get(video.id)?.views || 0,
      watchedSeconds: byVideo.get(video.id)?.seconds || 0,
      likes: video._count.likes,
    }));

    return NextResponse.json({
      scope: isAdmin ? "platform" : "creator",
      totals: {
        videos: videos.length,
        public: videos.filter((video) => video.visibility === "PUBLIC").length,
        private: videos.filter((video) => video.visibility === "PRIVATE").length,
        unlisted: videos.filter((video) => video.visibility === "UNLISTED").length,
        shorts: videos.filter((video) => video.isShort).length,
        ready: videos.filter((video) => video.status === "READY").length,
        trackedViews: events.length,
        watchedSeconds: events.reduce((total, event) => total + event.watchedSeconds, 0),
        likes: rows.reduce((total, video) => total + video.likes, 0),
      },
      videos: rows,
      note: !playbackAvailable
        ? "Playback-event tracking is currently unavailable. Video totals are still shown."
        : "Playback figures count authenticated viewers on this site after tracking was enabled. Your own views and logged-out views are excluded. They are not historical platform-wide view totals.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[studio-analytics] GET:", error);
    const diagnostic = error instanceof Error
      ? { name: error.name, message: error.message, code: "code" in error ? error.code : undefined }
      : { message: String(error) };

    return NextResponse.json({
      error: process.env.NODE_ENV !== "production" && diagnostic.message
        ? diagnostic.message
        : "Unable to load analytics.",
      diagnostic: process.env.NODE_ENV !== "production" ? diagnostic : undefined,
    }, {
      status: 500,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
}
