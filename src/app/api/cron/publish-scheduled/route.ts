import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notifyUser } from "@/lib/notifications";

function authorized(request: Request, secret: string) {
  const supplied = request.headers.get("authorization") || "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = process.env.SCHEDULED_PUBLISH_SECRET?.trim();
  if (!secret || secret.length < 32) {
    return NextResponse.json({ error: "Scheduled publishing service is not configured." }, { status: 503 });
  }
  if (!authorized(request, secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const now = new Date();
    const due = await prisma.video.findMany({
      where: {
        status: "READY",
        removedAt: null,
        visibility: "PRIVATE",
        scheduledAt: { lte: now },
        scheduledVisibility: { not: null },
      },
      orderBy: { scheduledAt: "asc" },
      take: 100,
      select: {
        id: true,
        title: true,
        scheduledVisibility: true,
        scheduledAt: true,
        channel: { select: { owner: { select: { id: true } } } },
      },
    });

    let published = 0;
    const notices: Array<{ userId: string; title: string; visibility: string }> = [];
    for (const video of due) {
      if (!video.scheduledVisibility) continue;
      const result = await prisma.video.updateMany({
        where: {
          id: video.id,
          status: "READY",
          removedAt: null,
          visibility: "PRIVATE",
          scheduledAt: { lte: now },
          scheduledVisibility: video.scheduledVisibility,
        },
        data: {
          visibility: video.scheduledVisibility,
          scheduledAt: null,
          scheduledVisibility: null,
        },
      });
      if (result.count > 0) {
        await prisma.videoPublishingEvent.create({
          data: {
            videoId: video.id,
            actorId: "SYSTEM",
            previousVisibility: "PRIVATE",
            previousScheduledAt: video.scheduledAt,
            previousScheduledVisibility: video.scheduledVisibility,
            newVisibility: video.scheduledVisibility,
            newScheduledAt: null,
            newScheduledVisibility: null,
          },
        });
        published += 1;
        notices.push({
          userId: video.channel.owner.id,
          title: video.title,
          visibility: video.scheduledVisibility,
        });
      }
    }

    await Promise.all(notices.map(item => notifyUser({
      userId: item.userId,
      type: "VIDEO_PUBLISHED",
      title: "Scheduled video published",
      message: `"${item.title}" is now ${item.visibility.toLowerCase()}.`,
      href: "/studio?tab=Videos",
      preference: "notifyPublishing",
    })));

    return NextResponse.json({
      success: true,
      checked: due.length,
      published,
      remainingDue: Math.max(0, due.length - published),
      processedAt: now.toISOString(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Scheduled publishing job failed:", error);
    return NextResponse.json({ error: "Scheduled publishing could not be completed." }, { status: 500 });
  }
}
