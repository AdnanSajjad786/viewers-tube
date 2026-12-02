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
      select: { id: true },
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
      WHERE e."videoId" = ${id}
        AND (e."targetVideoId" IS NULL OR target."id" IS NOT NULL)
      ORDER BY e."position" ASC
    `;

    return NextResponse.json({ elements }, {
      headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
    });
  } catch (error) {
    console.error("Public video elements lookup failed:", error);
    return NextResponse.json({ error: "Could not load video elements." }, { status: 500 });
  }
}
