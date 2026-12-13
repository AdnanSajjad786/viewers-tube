import { createB2Client } from "@/lib/b2-client";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";
import { notifyUser } from "@/lib/notifications";
import { S3Client, HeadObjectCommand, ListPartsCommand, CompleteMultipartUploadCommand } from "@aws-sdk/client-s3";

const MULTIPART_PART_SIZE = 64 * 1024 * 1024;


export const runtime = "nodejs";

export async function POST(request: Request) {
  let client: S3Client | undefined;

  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (session?.user?.id && !(await isEligibleStudioUserById(session.user.id))) {
      return NextResponse.json({ error: "Creator account is not eligible." }, { status: 403 });
    }
    if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = await request.json() as Record<string, unknown>;
    const videoId = body.videoId;

    if (typeof videoId !== "string" || videoId.length > 100) {
      return NextResponse.json({ error: "Invalid video ID." }, { status: 400 });
    }

    const rawSubtitles = Array.isArray(body.subtitles) ? body.subtitles : [];
    const rawChapters = Array.isArray(body.chapters) ? body.chapters : [];

    if (rawSubtitles.length > 10 || rawChapters.length > 100) {
      return NextResponse.json({ error: "Too many subtitle tracks or chapters." }, { status: 400 });
    }

    const cleanSubtitles: {
      languageCode: string; languageName: string; label: string;
      format: string; content: string; isDefault: boolean;
    }[] = [];

    for (const raw of rawSubtitles) {
      if (!raw || typeof raw !== "object") {
        return NextResponse.json({ error: "Invalid subtitle track." }, { status: 400 });
      }
      const item = raw as Record<string, unknown>;
      const languageCode = typeof item.languageCode === "string" ? item.languageCode.trim() : "";
      const languageName = typeof item.languageName === "string" ? item.languageName.trim() : "";
      const label = typeof item.label === "string" ? item.label.trim() : "";
      const format = typeof item.format === "string" ? item.format.toUpperCase() : "";
      const content = typeof item.content === "string" ? item.content : "";
      if (!/^[a-zA-Z0-9-]{2,20}$/.test(languageCode) ||
          !languageName || languageName.length > 60 ||
          !label || label.length > 80 ||
          !["SRT", "VTT"].includes(format) ||
          !content.trim() || content.length > 1024 * 1024 ||
          !/(-->|WEBVTT)/i.test(content)) {
        return NextResponse.json({ error: "A subtitle track has invalid details or content." }, { status: 400 });
      }
      cleanSubtitles.push({
        languageCode, languageName, label, format, content,
        isDefault: item.isDefault === true,
      });
    }

    if (cleanSubtitles.filter(item => item.isDefault).length > 1) {
      return NextResponse.json({ error: "Only one subtitle track can be the default." }, { status: 400 });
    }

    const cleanChapters: { title: string; startMs: number; position: number }[] = [];
    for (let index = 0; index < rawChapters.length; index++) {
      const raw = rawChapters[index];
      if (!raw || typeof raw !== "object") {
        return NextResponse.json({ error: "Invalid chapter." }, { status: 400 });
      }
      const item = raw as Record<string, unknown>;
      const title = typeof item.title === "string" ? item.title.trim() : "";
      const startMs = item.startMs;
      if (!title || title.length > 120 ||
          typeof startMs !== "number" || !Number.isSafeInteger(startMs) ||
          startMs < 0 || startMs > 86400000) {
        return NextResponse.json({ error: "A chapter has an invalid title or timestamp." }, { status: 400 });
      }
      cleanChapters.push({ title, startMs, position: index });
    }

    for (let index = 1; index < cleanChapters.length; index++) {
      if (cleanChapters[index].startMs <= cleanChapters[index - 1].startMs) {
        return NextResponse.json({ error: "Chapter timestamps must be in increasing order." }, { status: 400 });
      }
    }
    if (typeof videoId !== "string" || videoId.length > 100) {
      return NextResponse.json({ error: "Invalid video ID." }, { status: 400 });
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
        id: videoId,
        ...(actor.role === "ADMIN" ? {} : {
          channel: { owner: { id: session.user.id } },
        }),
        status: "PROCESSING",
      },
      include: { storageConnection: true },
    });

    if (!video || !video.storageConnection || !video.storageKey) {
      return NextResponse.json({ error: "Upload record not found." }, { status: 404 });
    }

    const connection = video.storageConnection;
    client = createB2Client(connection);


    // The database is authoritative for the multipart session.
    const uploadId = video.multipartUploadId;
    const suppliedUploadId = typeof body.uploadId === "string" ? body.uploadId : "";
    const rawParts = Array.isArray(body.parts) ? body.parts : [];
    const partSize = video.multipartPartSize || MULTIPART_PART_SIZE;
    const expectedParts = Math.ceil(Number(video.sizeBytes) / partSize);

    if (!Number.isSafeInteger(partSize) || partSize < 5 * 1024 * 1024 ||
        expectedParts < 1 || expectedParts > 10000 ||
        (rawParts.length !== 0 && rawParts.length !== expectedParts)) {
      return NextResponse.json({ error: "Multipart upload details are invalid." }, { status: 400 });
    }

    if (suppliedUploadId && uploadId && suppliedUploadId !== uploadId) {
      return NextResponse.json({ error: "Multipart session does not match this video." }, { status: 400 });
    }

    const submittedParts: { partNumber: number; etag: string }[] = [];
    for (let index = 0; index < rawParts.length; index++) {
      const raw = rawParts[index];
      if (!raw || typeof raw !== "object") {
        return NextResponse.json({ error: "An uploaded part is invalid." }, { status: 400 });
      }
      const part = raw as Record<string, unknown>;
      const partNumber = part.partNumber;
      const etag = typeof part.etag === "string" ? part.etag.trim() : "";
      if (partNumber !== index + 1 || !etag || etag.length > 200) {
        return NextResponse.json({ error: "Uploaded parts are incomplete or out of order." }, { status: 400 });
      }
      submittedParts.push({ partNumber, etag });
    }

    const normalizeETag = (value: string) => value.trim().replace(/^"|"$/g, "");

    // Idempotent completion: accept an already assembled object only when
    // its exact size and content type match this database upload record.
    let assembledObject = await client.send(new HeadObjectCommand({
      Bucket: connection.bucketName,
      Key: video.storageKey,
    })).catch(() => null);

    let alreadyAssembled = !!assembledObject &&
      assembledObject.ContentLength != null &&
      BigInt(assembledObject.ContentLength) === video.sizeBytes &&
      assembledObject.ContentType === video.contentType;

    if (!alreadyAssembled) {
      if (!uploadId) {
        return NextResponse.json({ error: "No active multipart session exists for this video." }, { status: 409 });
      }

      // Verify every submitted ETag and part size against Backblaze B2.
      const actualParts = new Map<number, { etag: string; size: number }>();
      let marker: string | undefined;
      let pages = 0;

      do {
        const listed = await client.send(new ListPartsCommand({
          Bucket: connection.bucketName,
          Key: video.storageKey,
          UploadId: uploadId,
          PartNumberMarker: marker,
        }));

        for (const part of listed.Parts || []) {
          if (
            typeof part.PartNumber !== "number" ||
            typeof part.ETag !== "string" ||
            typeof part.Size !== "number"
          ) {
            throw new Error("Backblaze returned an invalid multipart part.");
          }
          actualParts.set(part.PartNumber, {
            etag: part.ETag,
            size: part.Size,
          });
        }

        pages++;
        if (pages > 100) throw new Error("Multipart part listing exceeded its safety limit.");
        marker = listed.IsTruncated ? listed.NextPartNumberMarker : undefined;
        if (listed.IsTruncated && !marker) {
          throw new Error("Backblaze multipart pagination did not return a next marker.");
        }
      } while (marker !== undefined);

      if (actualParts.size !== expectedParts) {
        return NextResponse.json({ error: "Backblaze part count does not match the upload." }, { status: 400 });
      }

      const verifiedParts: { PartNumber: number; ETag: string }[] = [];

      for (let partNumber = 1; partNumber <= expectedParts; partNumber++) {
        const actual = actualParts.get(partNumber);
        const expectedSize = Math.min(
          partSize,
          Number(video.sizeBytes) - ((partNumber - 1) * partSize)
        );
        const submitted = submittedParts[partNumber - 1];

        if (
          !actual ||
          actual.size !== expectedSize ||
          (submitted && normalizeETag(actual.etag) !== normalizeETag(submitted.etag))
        ) {
          return NextResponse.json({
            error: `Backblaze verification failed for part ${partNumber}.`,
          }, { status: 400 });
        }

        verifiedParts.push({
          PartNumber: partNumber,
          ETag: actual.etag,
        });
      }

      try {
        await client.send(new CompleteMultipartUploadCommand({
          Bucket: connection.bucketName,
          Key: video.storageKey,
          UploadId: uploadId,
          MultipartUpload: { Parts: verifiedParts },
        }));
      } catch (completionError) {
        // A concurrent/retried completion may already have assembled the object.
        assembledObject = await client.send(new HeadObjectCommand({
          Bucket: connection.bucketName,
          Key: video.storageKey,
        })).catch(() => null);

        alreadyAssembled = !!assembledObject &&
          assembledObject.ContentLength != null &&
          BigInt(assembledObject.ContentLength) === video.sizeBytes &&
          assembledObject.ContentType === video.contentType;

        if (!alreadyAssembled) throw completionError;
      }
    }

    const result = await client.send(new HeadObjectCommand({
      Bucket: connection.bucketName,
      Key: video.storageKey,
    }));

    if (
      !result.ContentLength ||
      BigInt(result.ContentLength) !== video.sizeBytes ||
      result.ContentType !== video.contentType
    ) {
      await prisma.video.update({
        where: { id: video.id },
        data: { status: "FAILED" },
      });
      return NextResponse.json({ error: "Uploaded file size or type did not match the upload request." }, { status: 400 });
    }

    let transcodeJobQueued = false;

  await prisma.$transaction(async (tx) => {
      // Keep the video PROCESSING until the worker finishes all renditions.

      // Replace metadata atomically on a completion retry.
      await tx.videoSubtitle.deleteMany({ where: { videoId: video.id } });
      await tx.videoChapter.deleteMany({ where: { videoId: video.id } });

      if (cleanSubtitles.length) {
        await tx.videoSubtitle.createMany({
          data: cleanSubtitles.map(item => ({ ...item, videoId: video.id })),
        });
      }
      if (cleanChapters.length) {
        await tx.videoChapter.createMany({
          data: cleanChapters.map(item => ({ ...item, videoId: video.id })),
        });
      }

      // Queue once; retries must not overwrite an existing job.
      const queueResult = await tx.transcodeJob.createMany({
      data: [{ videoId: video.id, status: "PENDING" }],
      skipDuplicates: true,
    });
    transcodeJobQueued = queueResult.count > 0;

      await tx.video.update({
        where: { id: video.id },
        data: {
          multipartUploadId: null,
          multipartPartSize: null,
          multipartExpiresAt: null,
        },
      });
    });

    if (transcodeJobQueued) await notifyUser({
      userId: session.user.id,
      type: "UPLOAD_QUEUED",
      title: "Upload received",
      message: "Your video upload has been verified and queued for processing.",
      href: "/studio?tab=Videos",
      preference: "notifyUploadStatus",
    });
    return NextResponse.json({ success: true, videoId: video.id });
  } catch (error) {
    console.error("Video upload completion failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not verify the uploaded video." }, { status: 500 });
  } finally {
    client?.destroy();
  }
}
