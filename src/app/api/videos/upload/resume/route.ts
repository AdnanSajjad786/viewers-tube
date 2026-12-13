import { createB2Client } from "@/lib/b2-client";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { ListPartsCommand, UploadPartCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let client: ReturnType<typeof createB2Client> | undefined;
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const eligible = await isEligibleStudioUserById(session.user.id);
    if (!eligible) return NextResponse.json({ error: "Studio access required." }, { status: 403 });

    const body = await request.json();
    if (typeof body.videoId !== "string" || body.videoId.length > 100) {
      return NextResponse.json({ error: "A valid video ID is required." }, { status: 400 });
    }

    const actor = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true },
    });
    if (!actor || !["ADMIN", "CREATOR"].includes(actor.role)) {
      return NextResponse.json({ error: "Studio access required." }, { status: 403 });
    }

    const video = await prisma.video.findFirst({
      where: {
        id: body.videoId,
        ...(actor.role === "ADMIN" ? {} : {
          channel: { owner: { id: session.user.id } },
        }),
        status: "PROCESSING",
        transcodeJob: { is: null },
      },
      include: { storageConnection: true },
    });

    if (!video || !video.storageConnection || !video.storageKey ||
        !video.multipartUploadId || !video.multipartPartSize || !video.sizeBytes) {
      return NextResponse.json({ error: "This upload cannot be resumed." }, { status: 404 });
    }

    if (video.multipartExpiresAt && video.multipartExpiresAt.getTime() < Date.now()) {
      return NextResponse.json({ error: "This upload session has expired." }, { status: 410 });
    }

    const totalParts = Math.ceil(Number(video.sizeBytes) / video.multipartPartSize);
    if (!Number.isSafeInteger(totalParts) || totalParts < 1 || totalParts > 10000) {
      return NextResponse.json({ error: "Invalid multipart upload configuration." }, { status: 400 });
    }

    client = createB2Client(video.storageConnection);
    const completed = new Map<number, { etag: string; size: number }>();
    let marker: string | undefined;

    do {
      const result = await client.send(new ListPartsCommand({
        Bucket: video.storageConnection.bucketName,
        Key: video.storageKey,
        UploadId: video.multipartUploadId,
        PartNumberMarker: marker,
      }));

      for (const part of result.Parts ?? []) {
        if (typeof part.PartNumber === "number" && part.ETag && typeof part.Size === "number") {
          completed.set(part.PartNumber, { etag: part.ETag, size: part.Size });
        }
      }
      marker = result.IsTruncated ? result.NextPartNumberMarker : undefined;
    } while (marker !== undefined);

    const missingParts = [];
    for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
      if (completed.has(partNumber)) continue;
      const url = await getSignedUrl(client, new UploadPartCommand({
        Bucket: video.storageConnection.bucketName,
        Key: video.storageKey,
        UploadId: video.multipartUploadId,
        PartNumber: partNumber,
      }), { expiresIn: 3600 });
      missingParts.push({ partNumber, url });
    }

    return NextResponse.json({
      success: true,
      videoId: video.id,
      partSize: video.multipartPartSize,
      totalParts,
      fileSize: video.sizeBytes.toString(),
      contentType: video.contentType,
      completedParts: Array.from(completed.entries()).map(([partNumber, part]) => ({
        partNumber, etag: part.etag, size: part.size,
      })),
      missingParts,
    });
  } catch (error) {
    console.error("Upload resume failed:", error);
    return NextResponse.json({ error: "Unable to resume upload." }, { status: 500 });
  } finally {
    client?.destroy();
  }
}
