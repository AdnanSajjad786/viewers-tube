import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const now = new Date();
    const video = await prisma.video.findFirst({
      where: {
        id,
        status: "READY",
        removedAt: null,
        visibility: { in: ["PUBLIC", "UNLISTED"] },
        OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }],
        channel: { owner: { creatorTerminatedAt: null } },
      },
      select: { id: true, durationMs: true },
    });
    if (!video) return NextResponse.json({ error: "Video unavailable." }, { status: 404 });

    const elements = await prisma.$queryRaw<Array<{
      id: string; type: string; title: string; targetVideoId: string | null;
      targetUrl: string | null; startMs: number; durationMs: number; position: number;
      targetTitle: string | null;
    }>>`
      SELECT e."id", e."type", e."title", e."targetVideoId", e."targetUrl",
             e."startMs", e."durationMs", e."position",
             target."title" AS "targetTitle"
      FROM "VideoElement" e
      LEFT JOIN "Video" target
        ON target."id" = e."targetVideoId"
       AND target."status" = 'READY'
       AND target."removedAt" IS NULL
       AND target."visibility" IN ('PUBLIC', 'UNLISTED')
       AND (target."scheduledAt" IS NULL OR target."scheduledAt" <= ${now})
       AND EXISTS (
         SELECT 1
         FROM "Channel" target_channel
         INNER JOIN "User" target_owner
           ON target_owner."id" = target_channel."userId"
         WHERE target_channel."id" = target."channelId"
           AND target_owner."creatorTerminatedAt" IS NULL
       )
      WHERE e."videoId" = ${id}
        AND (e."targetVideoId" IS NULL OR target."id" IS NOT NULL)
      ORDER BY e."position" ASC
    `;

    const visibleElements = video.durationMs === null
      ? elements
      : elements.filter(item => item.startMs + item.durationMs <= video.durationMs!);

    return NextResponse.json({ elements: visibleElements }, {
      headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
    });
  } catch (error) {
    console.error("Public video elements lookup failed:", error);
    return NextResponse.json({ error: "Could not load video elements." }, { status: 500 });
  }
}
