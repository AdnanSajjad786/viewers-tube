import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const posts = await prisma.studioWorkspaceItem.findMany({
      where: {
        type: "POST",
        status: "PUBLISHED",
        visibility: "PUBLIC",
        publishedAt: { not: null },
        owner: { is: { creatorTerminatedAt: null } },
      },
      orderBy: { publishedAt: "desc" },
      take: 40,
      select: {
        id: true,
        title: true,
        body: true,
        tags: true,
        publishedAt: true,
        updatedAt: true,
        owner: {
          select: {
            displayName: true,
            username: true,
            channel: { select: { name: true, slug: true } },
          },
        },
      },
    });

    const items = posts.map(post => ({
      id: post.id,
      title: post.title,
      body: post.body,
      tags: post.tags,
      publishedAt: post.publishedAt,
      updatedAt: post.updatedAt,
      creator: post.owner.channel?.name || post.owner.displayName || post.owner.username || "Creator",
      channelSlug: post.owner.channel?.slug ?? null,
    }));

    return NextResponse.json({ items }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Public posts feed failed:", error);
    return NextResponse.json(
      { error: "Public posts are temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
