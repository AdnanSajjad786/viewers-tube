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

    const result = await prisma.$transaction(async (tx) => {
      // Always inspect the newest event, including events already rolled back.
      const latest = await tx.videoPublishingEvent.findFirst({
        where: { videoId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });

      if (!latest || latest.rolledBackAt) {
        return { status: "NO_UNUSED" as const };
      }

      const current = await tx.video.findUnique({
        where: { id },
        select: {
          id: true,
          visibility: true,
          scheduledAt: true,
          scheduledVisibility: true,
        },
      });

      if (!current) return { status: "STALE" as const };

      const sameDate = (a: Date | null, b: Date | null) =>
        a === null ? b === null : b !== null && a.getTime() === b.getTime();

      // Do not overwrite publishing settings changed after this history event.
      if (
        current.visibility !== latest.newVisibility ||
        !sameDate(current.scheduledAt, latest.newScheduledAt) ||
        current.scheduledVisibility !== latest.newScheduledVisibility
      ) {
        return { status: "STALE" as const };
      }

      // Compare-and-set the video state before claiming the history event.
      const restored = await tx.video.updateMany({
        where: {
          id,
          visibility: current.visibility,
          scheduledAt: current.scheduledAt,
          scheduledVisibility: current.scheduledVisibility,
        },
        data: {
          visibility: latest.previousVisibility,
          scheduledAt: latest.previousScheduledAt,
          scheduledVisibility: latest.previousScheduledVisibility,
        },
      });

      if (restored.count !== 1) return { status: "STALE" as const };

      const claimed = await tx.videoPublishingEvent.updateMany({
        where: { id: latest.id, rolledBackAt: null },
        data: { rolledBackAt: new Date() },
      });

      // Throwing rolls back the video update as well.
      if (claimed.count !== 1) {
        throw new Error("PUBLISHING_ROLLBACK_CONFLICT");
      }

      return {
        status: "SUCCESS" as const,
        restoredVisibility: latest.previousVisibility,
      };
    });

    if (result.status === "NO_UNUSED") {
      return NextResponse.json({
        error: "There is no latest unused publishing change to roll back.",
      }, { status: 409 });
    }

    if (result.status === "STALE") {
      return NextResponse.json({
        error: "Publishing settings have changed since this history event. Refresh the history before trying again.",
      }, { status: 409 });
    }

    return NextResponse.json({
      success: true,
      restoredVisibility: result.restoredVisibility,
    });
  } catch (error) {
    console.error("Publishing rollback failed:", error);
    return NextResponse.json({ error: "Could not restore the previous publishing settings." }, { status: 500 });
  }
}
