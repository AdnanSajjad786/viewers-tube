import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const administrator = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true },
    });
    if (administrator?.role !== "ADMIN") {
      return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    }

    const { id } = await context.params;
    if (!id || id.length > 100) {
      return NextResponse.json({ error: "Invalid report ID." }, { status: 400 });
    }

    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const data = body as Record<string, unknown>;
    const decision = data.decision;
    const reviewerNote = typeof data.reviewerNote === "string"
      ? data.reviewerNote.trim()
      : "";

    if (
      (decision !== "DISMISSED" && decision !== "ACTION_TAKEN") ||
      reviewerNote.length > 2000 ||
      (decision === "ACTION_TAKEN" && reviewerNote.length < 10)
    ) {
      return NextResponse.json({
        error: "Choose DISMISSED or ACTION_TAKEN. An action requires a 10–2000 character review note.",
      }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const report = await tx.videoReport.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          reason: true,
          videoId: true,
          video: { select: { id: true, removedAt: true } },
        },
      });

      if (!report || report.status !== "PENDING") {
        throw new Error("REPORT_NOT_PENDING");
      }

      const reviewedAt = new Date();
      const updated = await tx.videoReport.updateMany({
        where: { id, status: "PENDING" },
        data: {
          status: decision,
          reviewedAt,
          reviewerNote: reviewerNote || null,
        },
      });

      if (updated.count !== 1) throw new Error("REPORT_NOT_PENDING");

      let videoRemoved = false;

      if (decision === "ACTION_TAKEN" && report.video.removedAt === null) {
        const removal = await tx.video.updateMany({
          where: { id: report.videoId, removedAt: null },
          data: {
            status: "REMOVED",
            visibility: "PRIVATE",
            removedAt: reviewedAt,
            removalReason: `Administrator moderation action following ${report.reason} report.`,
          },
        });
        videoRemoved = removal.count === 1;
      }

      return { reportId: report.id, decision, reviewedAt, videoRemoved };
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof Error && error.message === "REPORT_NOT_PENDING") {
      return NextResponse.json({
        error: "This report was not found or has already been reviewed.",
      }, { status: 409 });
    }

    console.error("Admin video report review failed:", error);
    return NextResponse.json({
      error: "Video report review could not be completed.",
    }, { status: 500 });
  }
}
