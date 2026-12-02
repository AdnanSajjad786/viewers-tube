import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const response = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" },
  });

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

export async function GET() {
  try {
    const userId = await currentUser();
    if (!userId) return response({ error: "Please sign in to view watch history." }, 401);

    const [user, history] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { watchHistoryPaused: true },
      }),
      prisma.watchHistory.findMany({
        where: { userId },
        orderBy: { watchedAt: "desc" },
        take: 200,
        include: {
          video: {
            select: {
              id: true, title: true, thumbnailUrl: true, status: true,
              visibility: true, channel: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    return response({
      paused: user?.watchHistoryPaused ?? false,
      history: history.filter((item) =>
        item.video.status === "READY" && item.video.visibility !== "PRIVATE"
      ),
    });
  } catch (error) {
    console.error("[watch-history] GET failed:", error);
    return response({ error: "Unable to load watch history." }, 500);
  }
}

export async function POST(request: Request) {
  try {
    const userId = await currentUser();
    if (!userId) return response({ error: "Sign in to save watch history." }, 401);

    const body = await request.json().catch(() => null);
    if (!body || typeof body.videoId !== "string" || !body.videoId.trim()) {
      return response({ error: "A valid video is required." }, 400);
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { watchHistoryPaused: true },
    });
    if (!user) return response({ error: "Account not found." }, 404);
    if (user.watchHistoryPaused) return response({ saved: false, paused: true });

    const video = await prisma.video.findFirst({
      where: {
        id: body.videoId.trim(),
        status: "READY",
        visibility: { not: "PRIVATE" },
      },
      select: { id: true },
    });
    if (!video) return response({ error: "Video is unavailable for history." }, 404);

    const numberOrNull = (value: unknown) =>
      typeof value === "number" && Number.isFinite(value) && value >= 0
        ? Math.min(Math.floor(value), 2147483647)
        : null;

    const progressSeconds = numberOrNull(body.progressSeconds) ?? 0;
    const durationSeconds = numberOrNull(body.durationSeconds);

    await prisma.watchHistory.upsert({
      where: { userId_videoId: { userId, videoId: video.id } },
      create: {
        userId, videoId: video.id, progressSeconds, durationSeconds,
        watchedAt: new Date(),
      },
      update: {
        progressSeconds, durationSeconds, watchedAt: new Date(),
      },
    });

    return response({ saved: true });
  } catch (error) {
    console.error("[watch-history] POST failed:", error);
    return response({ error: "Unable to save watch history." }, 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const userId = await currentUser();
    if (!userId) return response({ error: "Please sign in." }, 401);

    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (id) {
      await prisma.watchHistory.deleteMany({ where: { id, userId } });
    } else {
      await prisma.watchHistory.deleteMany({ where: { userId } });
    }
    return response({ deleted: true });
  } catch (error) {
    console.error("[watch-history] DELETE failed:", error);
    return response({ error: "Unable to delete watch history." }, 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const userId = await currentUser();
    if (!userId) return response({ error: "Please sign in." }, 401);

    const body = await request.json().catch(() => null);
    if (typeof body?.paused !== "boolean") {
      return response({ error: "A valid pause setting is required." }, 400);
    }

    await prisma.user.update({
      where: { id: userId },
      data: { watchHistoryPaused: body.paused },
    });
    return response({ paused: body.paused });
  } catch (error) {
    console.error("[watch-history] PATCH failed:", error);
    return response({ error: "Unable to update history settings." }, 500);
  }
}
