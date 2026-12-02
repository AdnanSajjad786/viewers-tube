import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

export async function GET(_request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    const video = await prisma.video.findFirst({
      where: { id, status: "READY", visibility: { in: ["PUBLIC", "UNLISTED"] }, removedAt: null },
      select: {
        id: true,
        commentsEnabled: true,
        audience: true,
        channel: { select: { owner: { select: { creatorCommentsEnabled: true } } } },
      },
    });
    if (!video) return NextResponse.json({ error: "Video not available." }, { status: 404 });

    if (!video.commentsEnabled || video.audience === "MADE_FOR_CHILDREN" || !video.channel.owner.creatorCommentsEnabled) {
      return NextResponse.json({ comments: [], commentsDisabled: true });
    }

    const comments = await prisma.comment.findMany({
      where: { videoId: id, parentId: null },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        user: { select: { id: true, displayName: true, image: true } },
        replies: {
          orderBy: { createdAt: "asc" },
          take: 30,
          include: { user: { select: { id: true, displayName: true, image: true } } },
        },
      },
    });
    return NextResponse.json({ comments });
  } catch {
    return NextResponse.json({ error: "Unable to load comments." }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const userId = await currentUser();
    if (!userId) return NextResponse.json({ error: "Sign in to comment." }, { status: 401 });

    const { id } = await context.params;
    const body = await request.json();
    const content = typeof body.content === "string" ? body.content.trim() : "";
    const parentId = typeof body.parentId === "string" ? body.parentId : null;

    if (!content || content.length > 3000) {
      return NextResponse.json({ error: "Comment must be between 1 and 3000 characters." }, { status: 400 });
    }

    const video = await prisma.video.findFirst({
      where: { id, status: "READY", visibility: { in: ["PUBLIC", "UNLISTED"] }, removedAt: null },
      select: {
        id: true,
        commentsEnabled: true,
        audience: true,
        channel: { select: { owner: { select: { creatorCommentsEnabled: true } } } },
      },
    });
    if (!video) return NextResponse.json({ error: "Video not available." }, { status: 404 });
    if (!video.commentsEnabled || video.audience === "MADE_FOR_CHILDREN") {
      return NextResponse.json({ error: "Comments are disabled for this video." }, { status: 403 });
    }
    if (!video.channel.owner.creatorCommentsEnabled) {
      return NextResponse.json({ error: "Comments are disabled by this creator." }, { status: 403 });
    }

    if (parentId) {
      const parent = await prisma.comment.findFirst({ where: { id: parentId, videoId: id }, select: { id: true } });
      if (!parent) return NextResponse.json({ error: "Reply target not found." }, { status: 404 });
    }

    const comment = await prisma.comment.create({
      data: { userId, videoId: id, content, parentId },
      include: { user: { select: { id: true, displayName: true, image: true } } },
    });
    return NextResponse.json({ comment }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Unable to post comment." }, { status: 500 });
  }
}
