import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const response = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

async function availableVideo(id: string) {
  return prisma.video.findFirst({
    where: {
      id,
      status: "READY",
      visibility: { in: ["PUBLIC", "UNLISTED"] },
      removedAt: null,
    },
    select: { id: true },
  });
}

async function result(videoId: string, userId: string | null) {
  const [likes, dislikes, mine] = await Promise.all([
    prisma.videoLike.count({ where: { videoId, reaction: "LIKE" } }),
    prisma.videoLike.count({ where: { videoId, reaction: "DISLIKE" } }),
    userId
      ? prisma.videoLike.findUnique({
          where: { userId_videoId: { userId, videoId } },
          select: { reaction: true },
        })
      : Promise.resolve(null),
  ]);

  return { likes, dislikes, reaction: mine?.reaction ?? null };
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!(await availableVideo(id))) return response({ error: "Video unavailable." }, 404);
    return response(await result(id, await currentUser()));
  } catch (error) {
    console.error("[video-reaction] GET:", error);
    return response({ error: "Unable to load reactions." }, 500);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await currentUser();
    if (!userId) return response({ error: "Please sign in to react." }, 401);

    const { id } = await context.params;
    if (!(await availableVideo(id))) return response({ error: "Video unavailable." }, 404);

    const body = await request.json().catch(() => null);
    const reaction = body?.reaction;
    if (reaction !== "LIKE" && reaction !== "DISLIKE") {
      return response({ error: "Choose LIKE or DISLIKE." }, 400);
    }

    await prisma.videoLike.upsert({
      where: { userId_videoId: { userId, videoId: id } },
      create: { userId, videoId: id, reaction },
      update: { reaction },
    });

    return response(await result(id, userId));
  } catch (error) {
    console.error("[video-reaction] POST:", error);
    return response({ error: "Unable to save your reaction." }, 500);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await currentUser();
    if (!userId) return response({ error: "Please sign in." }, 401);

    const { id } = await context.params;
    await prisma.videoLike.deleteMany({ where: { userId, videoId: id } });

    return response(await result(id, userId));
  } catch (error) {
    console.error("[video-reaction] DELETE:", error);
    return response({ error: "Unable to remove your reaction." }, 500);
  }
}
