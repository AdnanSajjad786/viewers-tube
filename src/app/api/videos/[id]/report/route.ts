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

const REASONS = [
  "SPAM",
  "HARASSMENT",
  "HATE_OR_ABUSE",
  "VIOLENCE",
  "SEXUAL_CONTENT",
  "COPYRIGHT",
  "MISINFORMATION",
  "OTHER",
] as const;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    const userId = session?.user?.id;
    if (!userId) return response({ error: "Please sign in to report a video." }, 401);

    const { id } = await context.params;
    const video = await prisma.video.findFirst({
      where: {
        id,
        status: "READY",
        visibility: { in: ["PUBLIC", "UNLISTED"] },
        removedAt: null,
      },
      select: { id: true },
    });
    if (!video) return response({ error: "Video unavailable." }, 404);

    const body = await request.json().catch(() => null);
    const reason = typeof body?.reason === "string" ? body.reason : "";
    const details = typeof body?.details === "string" ? body.details.trim() : "";

    if (!REASONS.includes(reason as typeof REASONS[number])) {
      return response({ error: "Select a valid report reason." }, 400);
    }
    if (details.length > 1000) {
      return response({ error: "Details must be 1,000 characters or fewer." }, 400);
    }

    const existing = await prisma.videoReport.findFirst({
      where: { userId, videoId: id, status: "PENDING" },
      select: { id: true },
    });
    if (existing) {
      return response({ message: "You already have a pending report for this video." }, 409);
    }

    const report = await prisma.videoReport.create({
      data: {
        userId,
        videoId: id,
        reason,
        details: details || null,
      },
      select: { id: true, status: true, createdAt: true },
    });

    return response({ message: "Report submitted for review.", report }, 201);
  } catch (error) {
    console.error("[video-report] POST:", error);
    return response({ error: "Unable to submit your report." }, 500);
  }
}
