import { createB2Client } from "@/lib/b2-client";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";
import { S3Client, CreateMultipartUploadCommand, UploadPartCommand, AbortMultipartUploadCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";


const TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const MAX_SIZE = 7 * 1024 * 1024 * 1024;
const MULTIPART_PART_SIZE = 64 * 1024 * 1024;

export const runtime = "nodejs";

export async function POST(request: Request) {
  let client: S3Client | undefined;
  let initializedVideoId: string | undefined;
  let multipartUploadId: string | undefined;
  let uploadBucket: string | undefined;
  let uploadKey: string | undefined;

  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (session?.user?.id && !(await isEligibleStudioUserById(session.user.id))) {
      return NextResponse.json({ error: "Creator account is not eligible." }, { status: 403 });
    }
    if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true, role: true, emailVerified: true,
        creatorAgreementAcceptedAt: true,
        creatorTerminatedAt: true, creatorSuspendedUntil: true,
        storageConnections: {
          where: { status: "VERIFIED" },
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        },
        channel: true,
      },
    });

    if (!user || !["ADMIN", "CREATOR"].includes(user.role)) {
      return NextResponse.json({ error: "Creator or Admin access required." }, { status: 403 });
    }

    if (user.role === "CREATOR" && (
      !user.emailVerified ||
      !user.creatorAgreementAcceptedAt ||
      user.creatorTerminatedAt ||
      (user.creatorSuspendedUntil && user.creatorSuspendedUntil > new Date())
    )) {
      return NextResponse.json({ error: "Your Creator account is not currently eligible to upload." }, { status: 403 });
    }

    const body = await request.json();
    const requestedConnectionId =
      typeof body.storageConnectionId === "string"
        ? body.storageConnectionId
        : null;

    const connection = requestedConnectionId
      ? user.storageConnections.find(item => item.id === requestedConnectionId)
      : user.storageConnections.find(item => item.isDefault) ?? user.storageConnections[0];

    if (!connection) {
      return NextResponse.json({
        error: requestedConnectionId
          ? "That storage connection does not belong to your account or is not verified."
          : "Connect and verify a Backblaze bucket first.",
      }, { status: 400 });
    }
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const rawHashtags: unknown[] = Array.isArray(body.hashtags) ? body.hashtags : [];
    const hashtags: string[] = Array.from(new Set<string>(
      rawHashtags
        .filter((tag: unknown): tag is string => typeof tag === "string")
        .map((tag: string) => tag.trim().replace(/^#+/, "").toLowerCase())
        .filter((tag: string) => /^[\p{L}\p{N}_-]{1,100}$/u.test(tag))
    ));
    const hashtagCharacters = hashtags.reduce<number>(
      (total, tag) => total + tag.length + 1,
      0
    );
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const language = typeof body.language === "string" ? body.language.trim() : "";
    const visibility = body.visibility;
    const scheduledAt = typeof body.scheduledAt === "string" && body.scheduledAt.trim()
      ? new Date(body.scheduledAt)
      : null;
    if (body.scheduledAt && (!scheduledAt || Number.isNaN(scheduledAt.getTime()) || scheduledAt <= new Date())) {
      return NextResponse.json({ error: "Choose a valid future publishing date and time." }, { status: 400 });
    }
    const contentType = typeof body.contentType === "string" ? body.contentType : "";
    const isShort = body.isShort === true;
    const remixAllowed = body.remixAllowed === true;

    const rawVideoTags: unknown[] = Array.isArray(body.videoTags) ? body.videoTags : [];
    const videoTags = rawVideoTags
      .filter((tag: unknown): tag is string => typeof tag === "string")
      .map((tag: string) => tag.trim())
      .filter(Boolean);

    const rawCollaborators: unknown[] = Array.isArray(body.collaborators) ? body.collaborators : [];
    const collaborators = rawCollaborators
      .filter((name: unknown): name is string => typeof name === "string")
      .map((name: string) => name.trim())
      .filter(Boolean);

    const audience = typeof body.audience === "string"
      ? body.audience
      : "NOT_MADE_FOR_CHILDREN";
    const ageRestricted = body.ageRestricted === true;
    const paidPromotion = body.paidPromotion === true;
    const brandPartnership = body.brandPartnership === true;
    const aiDisclosure = body.aiDisclosure === true;
    const license = typeof body.license === "string" ? body.license : "STANDARD";
    const embeddingAllowed = body.embeddingAllowed !== false;
    const notificationsEnabled = body.notificationsEnabled !== false;
    const commentsEnabled = body.commentsEnabled !== false;

    const recordingDate = typeof body.recordingDate === "string" && body.recordingDate.trim()
      ? new Date(body.recordingDate)
      : null;
    const recordingLocation = typeof body.recordingLocation === "string"
      ? body.recordingLocation.trim()
      : "";

    const size = Number(body.size);

    if (rawHashtags.length > 200 || hashtagCharacters > 20000 ||
        rawHashtags.some((tag: unknown) => typeof tag !== "string" || tag.length > 100)) {
      return NextResponse.json({ error: "Use up to 200 valid hashtags, with a combined maximum of 20,000 characters." }, { status: 400 });
    }
    if (!title || title.length > 180 || !description || description.length > 20000 ||
        category.length > 80 || language.length > 20 ||
        !["PUBLIC", "UNLISTED", "PRIVATE"].includes(visibility)) {
      return NextResponse.json({ error: "Enter a title, description (maximum 20,000 characters), valid category, language and visibility." }, { status: 400 });
    }
    if (!TYPES.has(contentType) || !Number.isSafeInteger(size) || size < 1 || size > MAX_SIZE) {
      return NextResponse.json({ error: "Use an MP4, WebM or MOV video no larger than 7 GB." }, { status: 400 });
    }

    if (
      rawVideoTags.length > 100 ||
      videoTags.length !== rawVideoTags.filter((tag: unknown) =>
        typeof tag === "string" && tag.trim()
      ).length ||
      videoTags.some(tag => tag.length > 60)
    ) {
      return NextResponse.json({ error: "Use up to 100 video tags, each no longer than 60 characters." }, { status: 400 });
    }

    if (
      rawCollaborators.length > 20 ||
      collaborators.length !== rawCollaborators.filter((name: unknown) =>
        typeof name === "string" && name.trim()
      ).length ||
      collaborators.some(name => name.length > 100)
    ) {
      return NextResponse.json({ error: "Use up to 20 collaborators, each no longer than 100 characters." }, { status: 400 });
    }

    if (!["MADE_FOR_CHILDREN", "NOT_MADE_FOR_CHILDREN"].includes(audience)) {
      return NextResponse.json({ error: "Choose a valid audience setting." }, { status: 400 });
    }

    if (!["STANDARD", "CC_BY", "CC_BY_SA", "CC_BY_NC", "CC0"].includes(license)) {
      return NextResponse.json({ error: "Choose a valid copyright license." }, { status: 400 });
    }

    if (
      (recordingDate && Number.isNaN(recordingDate.getTime())) ||
      recordingLocation.length > 160
    ) {
      return NextResponse.json({ error: "Check the recording date and location." }, { status: 400 });
    }

    let channel = user.channel;
    if (!channel && user.role === "ADMIN") {
      channel = await prisma.channel.create({
        data: {
          userId: user.id,
          name: "Viewers Tube Admin",
          slug: `admin-${user.id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(-16)}`,
        },
      });
    }
    if (!channel) return NextResponse.json({ error: "Your channel is not ready." }, { status: 400 });

    client = createB2Client(connection);

    const video = await prisma.video.create({
      data: {
        channelId: channel.id,
        title,
        description,
        hashtags,
        videoTags,
        collaborators,
        isShort,
        remixAllowed,
        audience,
        ageRestricted,
        paidPromotion,
        brandPartnership,
        aiDisclosure,
        license,
        embeddingAllowed,
        notificationsEnabled,
        commentsEnabled,
        recordingDate,
        recordingLocation: recordingLocation || null,
        category: category || null,
        language: language || null,
        visibility: scheduledAt ? "PRIVATE" : visibility,
        scheduledAt,
        scheduledVisibility: scheduledAt ? visibility : null,
        contentType,
        sizeBytes: BigInt(size),
        storageConnectionId: connection.id,
        storageKey: `${connection.prefix ? connection.prefix + "/" : ""}${user.id}/${crypto.randomUUID()}`,
        status: "PROCESSING",
      },
      select: { id: true, storageKey: true },
    });

    initializedVideoId = video.id;
    uploadBucket = connection.bucketName;
    uploadKey = video.storageKey!;

    const created = await client.send(new CreateMultipartUploadCommand({
      Bucket: connection.bucketName,
      Key: video.storageKey!,
      ContentType: contentType,
    }));

    if (!created.UploadId) {
      throw new Error("Storage provider did not return a multipart upload ID.");
    }
    multipartUploadId = created.UploadId;

    // Persist the B2 multipart session so refresh-resume and expiry cleanup
    // can recover it without trusting browser-supplied session identifiers.
    if (!initializedVideoId) {
      throw new Error("Upload video record is unavailable.");
    }

    await prisma.video.update({
      where: { id: initializedVideoId },
      data: {
        multipartUploadId,
        multipartPartSize: MULTIPART_PART_SIZE,
        multipartExpiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000),
      },
    });


    const partCount = Math.ceil(size / MULTIPART_PART_SIZE);
    const parts: { partNumber: number; url: string }[] = [];

    for (let partNumber = 1; partNumber <= partCount; partNumber++) {
      const command = new UploadPartCommand({
        Bucket: connection.bucketName,
        Key: video.storageKey!,
        UploadId: created.UploadId,
        PartNumber: partNumber,
      });
      parts.push({
        partNumber,
        url: await getSignedUrl(client, command, { expiresIn: 21600 }),
      });
    }

    return NextResponse.json({
      videoId: video.id,
      uploadId: created.UploadId,
      partSize: MULTIPART_PART_SIZE,
      parts,
      expiresIn: 21600,
    });
  } catch (error) {
    console.error("Video upload initialization failed:", error instanceof Error ? error.message : "Unknown error");

    if (client && multipartUploadId && uploadBucket && uploadKey) {
      await client.send(new AbortMultipartUploadCommand({
        Bucket: uploadBucket,
        Key: uploadKey,
        UploadId: multipartUploadId,
      })).catch((cleanupError) => {
        console.warn("Multipart initialization cleanup failed:", cleanupError instanceof Error ? cleanupError.message : "Unknown error");
      });
    }

    if (initializedVideoId) {
      await prisma.video.updateMany({
        where: { id: initializedVideoId, status: "PROCESSING" },
        data: { status: "FAILED" },
      }).catch((cleanupError) => {
        console.warn("Upload record cleanup failed:", cleanupError instanceof Error ? cleanupError.message : "Unknown error");
      });
    }

    return NextResponse.json({ error: "Could not start the upload. Please retry." }, { status: 500 });
  } finally {
    client?.destroy();
  }
}
