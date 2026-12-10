import { createB2Client } from "@/lib/b2-client";
import { AbortMultipartUploadCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let client: ReturnType<typeof createB2Client> | undefined;

  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = await request.json();
    if (typeof body.videoId !== "string" || body.videoId.length > 100) {
      return NextResponse.json({ error: "Invalid video ID." }, { status: 400 });
    }

    const video = await prisma.video.findFirst({
      where: {
        id: body.videoId,
        channel: { owner: { id: session.user.id } },
        status: "PROCESSING",
        transcodeJob: { is: null },
      },
      include: { storageConnection: true },
    });

    if (!video) {
      return NextResponse.json({ success: true, updated: 0 });
    }

    const uploadId = typeof body.uploadId === "string" ? body.uploadId : "";
    if (uploadId && video.storageConnection && video.storageKey) {
      client = createB2Client(video.storageConnection);
      try {
        await client.send(new AbortMultipartUploadCommand({
          Bucket: video.storageConnection.bucketName,
          Key: video.storageKey,
          UploadId: uploadId,
        }));
      } catch (error) {
        // The multipart upload may already have been completed or expired.
        console.warn("Multipart abort did not complete:", error instanceof Error ? error.message : "Unknown error");
      }
    }

    const result = await prisma.video.updateMany({
      where: {
        id: video.id,
        status: "PROCESSING",
        channel: { owner: { id: session.user.id } },
        transcodeJob: { is: null },
      },
      data: { status: "FAILED" },
    });

    return NextResponse.json({ success: true, updated: result.count });
  } catch (error) {
    console.error("Upload cancellation cleanup failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not clean up upload record." }, { status: 500 });
  } finally {
    client?.destroy();
  }
}
