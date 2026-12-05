import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const video = await prisma.video.findFirst({
      where: {
        id,
        status: "READY",
        removedAt: null,
        visibility: { in: ["PUBLIC", "UNLISTED"] },
        OR: [
          { scheduledAt: null },
          { scheduledAt: { lte: new Date() } },
        ],
        channel: {
          owner: {
            creatorTerminatedAt: null,
          },
        },
      },
      select: {
        subtitles: {
          orderBy: [{ isDefault: "desc" }, { languageName: "asc" }],
          select: {
            id: true, languageCode: true, languageName: true,
            label: true, format: true, content: true, isDefault: true,
          },
        },
        chapters: {
          orderBy: [{ position: "asc" }],
          select: { id: true, title: true, startMs: true, position: true },
        },
      },
    });
    if (!video) return NextResponse.json({ error: "Video unavailable." }, { status: 404 });
    return NextResponse.json(video, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Video captions lookup failed:", error);
    return NextResponse.json({ error: "Could not load captions." }, { status: 500 });
  }
}
