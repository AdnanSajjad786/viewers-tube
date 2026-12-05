import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";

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

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });

    if (!user || !["ADMIN", "CREATOR"].includes(user.role)) {
      return NextResponse.json({ error: "Admin or Creator access required." }, { status: 403 });
    }

    const comments = await prisma.comment.findMany({
      where: {
        parentId: null,
        ...(user.role === "ADMIN"
          ? {}
          : { video: { channel: { owner: { id: user.id } } } }),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        user: {
          select: { id: true, displayName: true, image: true },
        },
        video: {
          select: {
            id: true,
            title: true,
            channel: { select: { name: true } },
          },
        },
        replies: {
          orderBy: { createdAt: "asc" },
          take: 30,
          include: {
            user: {
              select: { id: true, displayName: true, image: true },
            },
          },
        },
      },
    });

    return NextResponse.json({
      scope: user.role === "ADMIN" ? "platform" : "creator",
      comments: comments.map((comment) => ({
        id: comment.id,
        content: comment.content,
        createdAt: comment.createdAt.toISOString(),
        user: comment.user,
        video: comment.video,
        replies: comment.replies.map((reply) => ({
          id: reply.id,
          content: reply.content,
          createdAt: reply.createdAt.toISOString(),
          user: reply.user,
        })),
      })),
    }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Studio comments listing failed:", error);
    return NextResponse.json(
      { error: "Could not load Studio comments." },
      { status: 500 },
    );
  }
}
