import { NextResponse } from "next/server";
import { headers } from "next/headers";
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";
import { notifyUser } from "@/lib/notifications";
import { createB2Client } from "@/lib/b2-client";

type Context = { params: Promise<{ id: string }> };

function normalizedThumbnailPrefix(value: string) {
  const prefix = value.replace(/^\/+|\/+$/g, "");
  if (
    prefix.includes("\\") ||
    prefix.split("/").some((part) => !part || part === "." || part === "..")
  ) return null;
  return prefix;
}

function isExactCustomThumbnailUrl(
  value: string,
  videoId: string,
  rawPrefix: string,
) {
  try {
    if (!value.startsWith("/") || value.startsWith("//")) return false;

    const parsed = new URL(value, "https://viewers-tube.invalid");
    const prefix = normalizedThumbnailPrefix(rawPrefix);
    if (prefix === null) return false;

    const expectedPath =
      `/api/studio/videos/${encodeURIComponent(videoId)}/thumbnail`;
    const keys = parsed.searchParams.getAll("key");
    const params = [...parsed.searchParams.keys()];

    if (
      parsed.origin !== "https://viewers-tube.invalid" ||
      parsed.pathname !== expectedPath ||
      parsed.hash ||
      keys.length !== 1 ||
      params.length !== 1
    ) return false;

    const parts = keys[0].split("/");
    const expected = [
      ...(prefix ? prefix.split("/") : []),
      "video-thumbnails",
      videoId,
    ];

    return (
      parts.length === expected.length + 1 &&
      expected.every((part, index) => parts[index] === part) &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$/i
        .test(parts[parts.length - 1])
    );
  } catch {
    return false;
  }
}

function isExactGeneratedThumbnailUrl(value: string, videoId: string) {
  try {
    if (!value.startsWith("/") || value.startsWith("//")) return false;
    const parsed = new URL(value, "https://viewers-tube.invalid");
    return (
      parsed.origin === "https://viewers-tube.invalid" &&
      parsed.pathname === `/api/videos/${encodeURIComponent(videoId)}/thumbnail` &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

async function authorizedVideo(id: string) {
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
    return { response: NextResponse.json({ error: "Admin or Creator access required." }, { status: 403 }) };
  }

  const video = await prisma.video.findUnique({
    where: { id },
    include: {
      channel: { include: { owner: { select: {
        id: true,
        role: true,
        creatorApplicationStatus: true,
        creatorSuspendedUntil: true,
        creatorTerminatedAt: true,
      } } } },
      storageConnection: true,
      transcodeJob: true,
    },
  });

  if (!video) {
    return { response: NextResponse.json({ error: "Video not found." }, { status: 404 }) };
  }

  if (user.role !== "ADMIN" && video.channel.owner.id !== user.id) {
    return { response: NextResponse.json({ error: "You can manage only your own videos." }, { status: 403 }) };
  }

  return { user, video };
}

export const runtime = "nodejs";

export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await authorizedVideo(id);
    if ("response" in access) return access.response;

    const body = await request.json();
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const language = typeof body.language === "string" ? body.language.trim() : "";
    const hashtagsInput = typeof body.hashtags === "string"
      ? body.hashtags
      : access.video.hashtags.join(" ");
    const hashtags = hashtagsInput.trim().split(/[\s,]+/).filter(Boolean);
    if (hashtags.length > 200 || hashtags.some((tag: string) => typeof tag !== 'string' || tag.length > 100 || !/^#?[\p{L}\p{N}_-]+$/u.test(tag))) {
      return NextResponse.json({ error: 'Invalid hashtags: maximum 200 tags, 100 characters each.' }, { status: 400 });
    }
    const videoTagsInput: string = typeof body.videoTags === "string"
      ? body.videoTags
      : access.video.videoTags.join(" ");
    const videoTags: string[] = Array.from(
      new Set<string>(
        videoTagsInput.split(/[\s,]+/)
          .map(tag => tag.trim().replace(/^#/, "").toLowerCase())
          .filter(tag => tag.length > 0)
      )
    );
    const collaboratorsInput: string = typeof body.collaborators === "string"
      ? body.collaborators
      : access.video.collaborators.join(", ");
    const collaborators: string[] = Array.from(
      new Set<string>(
        collaboratorsInput.split(",")
          .map(name => name.trim())
          .filter(name => name.length > 0)
      )
    );
    const thumbnailUrl = typeof body.thumbnailUrl === "string"
      ? body.thumbnailUrl.trim()
      : (access.video.thumbnailUrl || "");
    const thumbnailIsHttps = (() => {
      try {
        const parsed = new URL(thumbnailUrl);
        return parsed.protocol === "https:" && !!parsed.hostname;
      } catch {
        return false;
      }
    })();
    const generatedThumbnail =
      isExactGeneratedThumbnailUrl(thumbnailUrl, id);

    const customThumbnail =
      !!access.video.storageConnection &&
      access.video.storageConnection.status === "VERIFIED" &&
      isExactCustomThumbnailUrl(
        thumbnailUrl,
        id,
        access.video.storageConnection.prefix || "",
      );

    const safeThumbnail = !thumbnailUrl || (
      thumbnailUrl.length <= 2048 &&
      (thumbnailIsHttps || generatedThumbnail || customThumbnail)
    );
    if (videoTagsInput.length > 10000 || videoTags.length > 100 ||
        videoTags.some((tag: string) => tag.length > 60 || !/^[\p{L}\p{N}_-]+$/u.test(tag)) ||
        collaboratorsInput.length > 5000 || collaborators.length > 20 ||
        collaborators.some((name: string) => name.length > 100) || !safeThumbnail) {
      return NextResponse.json({ error: "Check video tags (maximum 100), collaborator names (maximum 20), and thumbnail URL (HTTPS only)." }, { status: 400 });
    }
    const visibility = body.visibility;
    const hasScheduleField = Object.prototype.hasOwnProperty.call(body, "scheduledAt");
    const scheduledAtInput = typeof body.scheduledAt === "string" ? body.scheduledAt.trim() : "";
    const scheduledAt = scheduledAtInput ? new Date(scheduledAtInput) : null;
    if (hasScheduleField && scheduledAtInput &&
        (!scheduledAt || Number.isNaN(scheduledAt.getTime()) || scheduledAt <= new Date())) {
      return NextResponse.json({ error: "Choose a valid future publishing date and time." }, { status: 400 });
    }
    const finalVisibility = hasScheduleField && scheduledAt ? "PRIVATE" : visibility;
    const isShort = typeof body.isShort === "boolean" ? body.isShort : undefined;
    const audience = typeof body.audience === "string" ? body.audience : access.video.audience;
    const license = typeof body.license === "string" ? body.license : access.video.license;
    const recordingDateInput = typeof body.recordingDate === "string" ? body.recordingDate.trim() : "";
    const recordingDate = recordingDateInput ? new Date(`${recordingDateInput}T00:00:00.000Z`) : null;
    const recordingLocation = typeof body.recordingLocation === "string"
      ? body.recordingLocation.trim() : "";
    const ageRestricted = typeof body.ageRestricted === "boolean" ? body.ageRestricted : access.video.ageRestricted;
    const paidPromotion = typeof body.paidPromotion === "boolean" ? body.paidPromotion : access.video.paidPromotion;
    const brandPartnership = typeof body.brandPartnership === "boolean" ? body.brandPartnership : access.video.brandPartnership;
    const aiDisclosure = typeof body.aiDisclosure === "boolean" ? body.aiDisclosure : access.video.aiDisclosure;
    const embeddingAllowed = typeof body.embeddingAllowed === "boolean" ? body.embeddingAllowed : access.video.embeddingAllowed;
    const notificationsEnabled = typeof body.notificationsEnabled === "boolean" ? body.notificationsEnabled : access.video.notificationsEnabled;
    const remixAllowed = typeof body.remixAllowed === "boolean" ? body.remixAllowed : access.video.remixAllowed;
    const commentsEnabled = typeof body.commentsEnabled === "boolean" ? body.commentsEnabled : access.video.commentsEnabled;

    if (!title || title.length > 180 || description.length > 5000 ||
        hashtagsInput.length > 20000 ||
        category.length > 80 || language.length > 20 ||
        !["PUBLIC", "UNLISTED", "PRIVATE"].includes(visibility) ||
        !["NOT_MADE_FOR_CHILDREN", "MADE_FOR_CHILDREN"].includes(audience) ||
        !["STANDARD", "CC_BY", "CC_BY_SA", "CC_BY_NC", "CC0"].includes(license) ||
        (recordingDateInput && (!/^\d{4}-\d{2}-\d{2}$/.test(recordingDateInput) ||
          !recordingDate || Number.isNaN(recordingDate.getTime()) ||
          recordingDate.toISOString().slice(0, 10) !== recordingDateInput)) ||
        recordingLocation.length > 160) {
      return NextResponse.json({ error: "Check the title, description, hashtags (maximum 20,000 characters), category, language and visibility fields." }, { status: 400 });
    }

    // Publishing requires a completed, active video and an eligible Creator.
    if (finalVisibility !== "PRIVATE") {
      if (access.video.status !== "READY" || access.video.removedAt !== null) {
        return NextResponse.json({
          error: "Only a fully processed, active video can be published. Wait for processing to finish.",
        }, { status: 409 });
      }

      const owner = access.video.channel.owner;
      if (owner.role === "CREATOR" && (
        owner.creatorApplicationStatus !== "APPROVED" ||
        owner.creatorTerminatedAt !== null ||
        (owner.creatorSuspendedUntil !== null && owner.creatorSuspendedUntil > new Date())
      )) {
        return NextResponse.json({
          error: "This Creator account is not currently eligible to publish videos.",
        }, { status: 403 });
      }
    }

    const nextScheduledAt = hasScheduleField ? scheduledAt : access.video.scheduledAt;
    const nextScheduledVisibility = hasScheduleField
      ? (scheduledAt ? visibility : null)
      : access.video.scheduledVisibility;
    const publishingChanged =
      access.video.visibility !== finalVisibility ||
      access.video.scheduledAt?.getTime() !== nextScheduledAt?.getTime() ||
      access.video.scheduledVisibility !== nextScheduledVisibility;

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.video.update({
        where: { id },
        data: {
          title,
          description: description || null,
          hashtags,
          videoTags,
          collaborators,
          thumbnailUrl: thumbnailUrl || null,
          category: category || null,
          language: language || null,
          visibility: finalVisibility,
          ...(hasScheduleField ? {
            scheduledAt,
            scheduledVisibility: scheduledAt ? visibility : null,
          } : {}),
          ...(isShort !== undefined ? { isShort } : {}),
          audience,
          ageRestricted,
          paidPromotion,
          brandPartnership,
          aiDisclosure,
          recordingDate,
          recordingLocation: recordingLocation || null,
          license,
          embeddingAllowed,
          notificationsEnabled,
          remixAllowed,
          commentsEnabled,
        },
        select: { id: true, updatedAt: true },
      });

      if (publishingChanged) {
        await tx.videoPublishingEvent.create({
          data: {
            videoId: id,
            actorId: access.user.id,
            previousVisibility: access.video.visibility,
            previousScheduledAt: access.video.scheduledAt,
            previousScheduledVisibility: access.video.scheduledVisibility,
            newVisibility: finalVisibility,
            newScheduledAt: nextScheduledAt,
            newScheduledVisibility: nextScheduledVisibility,
          },
        });
      }
      return result;
    });


    if (
      notificationsEnabled &&
      !scheduledAt &&
      finalVisibility === "PUBLIC" &&
      access.video.visibility !== "PUBLIC" &&
      access.video.status === "READY"
    ) {
      await notifyUser({
        userId: access.user.id,
        type: "VIDEO_PUBLISHED",
        title: "Video published",
        message: `Your video "${title}" is now public.`,
        href: "/studio?tab=Videos",
        preference: "notifyPublishing",
      });
    }

    return NextResponse.json({ success: true, updatedAt: updated.updatedAt.toISOString() });
  } catch (error) {
    console.error("Studio video update failed:", error);
    return NextResponse.json({ error: "Could not save video details." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await authorizedVideo(id);
    if ("response" in access) return access.response;

    const { video } = access;

    if (video.transcodeJob?.status === "RUNNING") {
      return NextResponse.json({
        error: "This video is currently being processed. Wait for processing to finish before deleting it.",
      }, { status: 409 });
    }

    if (video.storageKey && !video.storageConnection) {
      return NextResponse.json({
        error: "The video's original storage connection is missing. The video was not deleted.",
      }, { status: 409 });
    }

    const customThumbnailRoute = `/api/studio/videos/${encodeURIComponent(id)}/thumbnail`;
    const thumbnailClaimsCustomStorage =
      typeof video.thumbnailUrl === "string" &&
      video.thumbnailUrl.startsWith(customThumbnailRoute);

    const thumbnailKey = video.thumbnailUrl && video.storageConnection &&
      isExactCustomThumbnailUrl(
        video.thumbnailUrl,
        id,
        video.storageConnection.prefix || "",
      )
      ? new URL(video.thumbnailUrl, "https://viewers-tube.invalid").searchParams.get("key")
      : null;

    if (thumbnailClaimsCustomStorage && (!video.storageConnection || !thumbnailKey)) {
      return NextResponse.json({
        error: "The custom thumbnail storage key could not be verified. The video was not deleted.",
      }, { status: 409 });
    }

    // Delete only this video's source, HLS objects, and validated custom thumbnail.
    if ((video.storageKey || thumbnailKey) && video.storageConnection) {
      const client = createB2Client(video.storageConnection);
      const bucket = video.storageConnection.bucketName;
      const keys = new Set<string>();

      if (video.storageKey) keys.add(video.storageKey);
      if (thumbnailKey) keys.add(thumbnailKey);

      if (video.storageKey) {
        const prefix = `${video.storageKey}.hls/`;
        let continuationToken: string | undefined;

        do {
          const page = await client.send(new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          }));

          for (const object of page.Contents || []) {
            if (object.Key) keys.add(object.Key);
          }

          continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
        } while (continuationToken);
      }

      const allKeys = [...keys];

      for (let offset = 0; offset < allKeys.length; offset += 1000) {
        const batch = allKeys.slice(offset, offset + 1000);
        const result = await client.send(new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: false },
        }));

        if (result.Errors?.length) {
          console.error("B2 video deletion errors:", result.Errors.map((item) => ({
            key: item.Key, code: item.Code,
          })));

          return NextResponse.json({
            error: "Backblaze could not delete every video or thumbnail file. The database record was kept; retry after checking the storage connection.",
          }, { status: 502 });
        }
      }
    }

    // Keep moderation history, but detach it from the permanently deleted video.
    await prisma.$transaction(async (tx) => {
      await tx.moderationStrike.updateMany({
        where: { videoId: id },
        data: { videoId: null },
      });
      await tx.comment.updateMany({
        where: { videoId: id },
        data: { parentId: null },
      });
      await tx.comment.deleteMany({ where: { videoId: id } });
      await tx.videoLike.deleteMany({ where: { videoId: id } });
      await tx.video.delete({ where: { id } });
    });

    return NextResponse.json({ success: true, deletedVideoId: id });
  } catch (error) {
    console.error("Permanent video deletion failed:", error);
    return NextResponse.json({
      error: "Deletion failed. Check the server log and storage connection before retrying.",
    }, { status: 500 });
  }
}
