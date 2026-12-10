import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isEligibleStudioUserById } from "@/lib/creator-access";

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    }

    const eligible = await isEligibleStudioUserById(session.user.id);
    if (!eligible) {
      return NextResponse.json({ error: "Studio access required." }, { status: 403 });
    }

    const body: unknown = await request.json();
    if (
      typeof body !== "object" ||
      body === null ||
      !("videoId" in body) ||
      typeof body.videoId !== "string" ||
      body.videoId.length === 0 ||
      body.videoId.length > 100
    ) {
      return NextResponse.json({ error: "A valid video ID is required." }, { status: 400 });
    }

    // Only inspect a video owned by the authenticated user.
    const video = await prisma.video.findFirst({
      where: {
        id: body.videoId,
        channel: { owner: { id: session.user.id } },
      },
      select: {
        status: true,
        multipartUploadId: true,
        multipartPartSize: true,
        multipartExpiresAt: true,
        sizeBytes: true,
        storageConnection: { select: { id: true } },
        transcodeJob: { select: { id: true } },
      },
    });

    if (!video) {
      return NextResponse.json({ resumable: false });
    }

    const notExpired =
      !video.multipartExpiresAt ||
      video.multipartExpiresAt.getTime() > Date.now();

    const resumable =
      video.status === "PROCESSING" &&
      video.transcodeJob === null &&
      Boolean(video.multipartUploadId) &&
      Boolean(video.multipartPartSize) &&
      Boolean(video.sizeBytes) &&
      Boolean(video.storageConnection) &&
      notExpired;

    return NextResponse.json({ resumable });
  } catch (error) {
    console.error(
      "Upload session status check failed:",
      error instanceof Error ? error.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Could not verify the previous upload session." },
      { status: 500 }
    );
  }
}
