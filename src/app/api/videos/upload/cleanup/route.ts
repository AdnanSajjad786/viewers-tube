import { createB2Client } from "@/lib/b2-client";
import { AbortMultipartUploadCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.UPLOAD_CLEANUP_SECRET;
  const authorization = request.headers.get("authorization");

  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const expired = await prisma.video.findMany({
    where: {
      status: "PROCESSING",
      multipartUploadId: { not: null },
      multipartExpiresAt: { lte: new Date() },
      transcodeJob: { is: null },
    },
    include: { storageConnection: true },
    take: 100,
  });

  let cleaned = 0;
  let failed = 0;

  for (const video of expired) {
    if (!video.multipartUploadId || !video.storageConnection || !video.storageKey) {
      failed++;
      continue;
    }

    const client = createB2Client(video.storageConnection);
    try {
      await client.send(new AbortMultipartUploadCommand({
        Bucket: video.storageConnection.bucketName,
        Key: video.storageKey,
        UploadId: video.multipartUploadId,
      }));

      const result = await prisma.video.updateMany({
        where: {
          id: video.id,
          status: "PROCESSING",
          multipartUploadId: video.multipartUploadId,
          transcodeJob: { is: null },
        },
        data: {
          status: "FAILED",
          multipartUploadId: null,
          multipartPartSize: null,
          multipartExpiresAt: null,
        },
      });

      if (result.count) cleaned++;
    } catch (error) {
      failed++;
      console.error("Expired multipart cleanup failed for video:", video.id, error);
    } finally {
      client.destroy();
    }
  }

  return NextResponse.json({
    success: true,
    examined: expired.length,
    cleaned,
    failed,
  });
}
