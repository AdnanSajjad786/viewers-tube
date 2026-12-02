import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

async function accessVideo(id: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    return { response: NextResponse.json({ error: "Sign in required." }, { status: 401 }) };
  }
  if (!(await isEligibleStudioUserById(session.user.id))) {
    return { response: NextResponse.json({ error: "Creator account is not eligible." }, { status: 403 }) };
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true },
  });
  if (!user || !["ADMIN", "CREATOR"].includes(user.role)) {
    return { response: NextResponse.json({ error: "Studio access required." }, { status: 403 }) };
  }
  const video = await prisma.video.findUnique({
    where: { id },
    select: { id: true, visibility: true, scheduledAt: true, scheduledVisibility: true,
      channel: { select: { owner: { select: { id: true } } } } },
  });
  if (!video) return { response: NextResponse.json({ error: "Video not found." }, { status: 404 }) };
  if (user.role !== "ADMIN" && video.channel.owner.id !== user.id) {
    return { response: NextResponse.json({ error: "You can manage only your own videos." }, { status: 403 }) };
  }
  return { user, video };
}

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await accessVideo(id);
    if ("response" in access) return access.response;
    const events = await prisma.videoPublishingEvent.findMany({
      where: { videoId: id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true, actorId: true, previousVisibility: true, previousScheduledAt: true,
        previousScheduledVisibility: true, newVisibility: true, newScheduledAt: true,
        newScheduledVisibility: true, createdAt: true, rolledBackAt: true,
      },
    });
    return NextResponse.json({ events }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Publishing history read failed:", error);
    return NextResponse.json({ error: "Could not load publishing history." }, { status: 500 });
  }
}

export async function POST(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await accessVideo(id);
    if ("response" in access) return access.response;

    const latest = await prisma.videoPublishingEvent.findFirst({
      where: { videoId: id, rolledBackAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (!latest) {
      return NextResponse.json({ error: "There is no unused publishing change to roll back." }, { status: 409 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const claimed = await tx.videoPublishingEvent.updateMany({
        where: { id: latest.id, rolledBackAt: null },
        data: { rolledBackAt: new Date() },
      });
      if (claimed.count !== 1) return false;

      await tx.video.update({
        where: { id },
        data: {
          visibility: latest.previousVisibility,
          scheduledAt: latest.previousScheduledAt,
          scheduledVisibility: latest.previousScheduledVisibility,
        },
      });
      return true;
    });

    if (!result) {
      return NextResponse.json({ error: "This publishing change was already rolled back. Refresh and try again." }, { status: 409 });
    }
    return NextResponse.json({ success: true, restoredVisibility: latest.previousVisibility });
  } catch (error) {
    console.error("Publishing rollback failed:", error);
    return NextResponse.json({ error: "Could not restore the previous publishing settings." }, { status: 500 });
  }
}
