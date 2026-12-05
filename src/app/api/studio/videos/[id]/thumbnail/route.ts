import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";
import { createB2Client } from "@/lib/b2-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_BYTES + 256 * 1024;

type Context = { params: Promise<{ id: string }> };

class PayloadTooLargeError extends Error {}

function detectImage(bytes: Buffer) {
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    )
  ) return { mime: "image/png", ext: "png" };

  if (
    bytes.length >= 3 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255
  ) return { mime: "image/jpeg", ext: "jpg" };

  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) return { mime: "image/webp", ext: "webp" };

  return null;
}

function normalizedPrefix(value: string) {
  const prefix = value.replace(/^\/+|\/+$/g, "");
  if (
    prefix.includes("\\") ||
    prefix.split("/").some((part) => !part || part === "." || part === "..")
  ) return null;
  return prefix;
}

function exactThumbnailKey(key: string, videoId: string, rawPrefix: string) {
  if (!key || key.length > 1024) return false;

  const prefix = normalizedPrefix(rawPrefix);
  if (prefix === null) return false;

  const parts = key.split("/");
  const expected = [
    ...(prefix ? prefix.split("/") : []),
    "video-thumbnails",
    videoId,
  ];

  if (
    parts.length !== expected.length + 1 ||
    !expected.every((part, index) => parts[index] === part)
  ) return false;

  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpg|webp)$/i
    .test(parts[parts.length - 1]);
}

function readStoredThumbnailKey(
  value: string,
  videoId: string,
  rawPrefix: string,
  baseUrl: string,
) {
  try {
    if (!value.startsWith("/") || value.startsWith("//")) return null;

    const parsed = new URL(value, baseUrl);
    const expectedPath =
      `/api/studio/videos/${encodeURIComponent(videoId)}/thumbnail`;

    const keys = parsed.searchParams.getAll("key");
    const params = [...parsed.searchParams.keys()];

    if (
      parsed.origin !== new URL(baseUrl).origin ||
      parsed.pathname !== expectedPath ||
      parsed.hash ||
      parsed.username ||
      parsed.password ||
      keys.length !== 1 ||
      params.length !== 1 ||
      !exactThumbnailKey(keys[0], videoId, rawPrefix)
    ) return null;

    return keys[0];
  } catch {
    return null;
  }
}

async function readBoundedBody(request: Request) {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) {
      throw new Error("Invalid Content-Length.");
    }
    if (length > MAX_MULTIPART_BYTES) {
      throw new PayloadTooLargeError();
    }
  }

  if (!request.body) throw new Error("Missing request body.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      total += value.byteLength;
      if (total > MAX_MULTIPART_BYTES) {
        await reader.cancel("Multipart request too large.");
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("content-length");

  return new Request(request.url, {
    method: "POST",
    headers: requestHeaders,
    body,
  });
}

async function getVideoAccess(id: string) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user?.id) {
    return { response: NextResponse.json(
      { error: "Sign in required." }, { status: 401 }
    ) };
  }

  if (!(await isEligibleStudioUserById(session.user.id))) {
    return { response: NextResponse.json(
      { error: "Creator account is not eligible." }, { status: 403 }
    ) };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true },
  });

  if (!user || !["ADMIN", "CREATOR"].includes(user.role)) {
    return { response: NextResponse.json(
      { error: "Admin or Creator access required." }, { status: 403 }
    ) };
  }

  const video = await prisma.video.findUnique({
    where: { id },
    include: {
      channel: { include: { owner: { select: { id: true } } } },
      storageConnection: true,
    },
  });

  if (!video || video.removedAt) {
    return { response: NextResponse.json(
      { error: "Video not found." }, { status: 404 }
    ) };
  }

  if (user.role !== "ADMIN" && video.channel.owner.id !== user.id) {
    return { response: NextResponse.json(
      { error: "You can manage only your own videos." }, { status: 403 }
    ) };
  }

  return { user, video };
}

export async function POST(request: Request, context: Context) {
  let client: ReturnType<typeof createB2Client> | undefined;
  let uploadedKey: string | undefined;
  let uploadedBucket: string | undefined;

  try {
    const { id } = await context.params;
    const access = await getVideoAccess(id);
    if ("response" in access) return access.response;

    const { video } = access;
    const connection = video.storageConnection;

    if (!connection || connection.status !== "VERIFIED") {
      return NextResponse.json(
        { error: "This video's verified storage connection is unavailable." },
        { status: 503 }
      );
    }

    const boundedRequest = await readBoundedBody(request);
    const form = await boundedRequest.formData();
    const file = form.get("thumbnail");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Choose a thumbnail image." }, { status: 400 }
      );
    }

    if (file.size < 1 || file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Thumbnail must be between 1 byte and 5 MB." },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length !== file.size || bytes.length > MAX_BYTES) {
      return NextResponse.json(
        { error: "Thumbnail exceeds the permitted size." }, { status: 413 }
      );
    }

    const detected = detectImage(bytes);
    if (!detected) {
      return NextResponse.json(
        { error: "Use a valid JPEG, PNG, or WebP image." }, { status: 415 }
      );
    }

    const prefix = normalizedPrefix(connection.prefix || "");
    if (prefix === null) {
      return NextResponse.json(
        { error: "The storage prefix is invalid." }, { status: 500 }
      );
    }

    const previousKey = video.thumbnailUrl
      ? readStoredThumbnailKey(
          video.thumbnailUrl,
          id,
          connection.prefix || "",
          request.url,
        )
      : null;

    const key = [
      ...(prefix ? [prefix] : []),
      "video-thumbnails",
      id,
      `${randomUUID()}.${detected.ext}`,
    ].join("/");

    client = createB2Client(connection);
    uploadedKey = key;
    uploadedBucket = connection.bucketName;

    await client.send(new PutObjectCommand({
      Bucket: connection.bucketName,
      Key: key,
      Body: bytes,
      ContentLength: bytes.length,
      ContentType: detected.mime,
      Metadata: {
        videoid: id,
        owner: access.user.id,
        purpose: "custom-video-thumbnail",
      },
    }));

    const thumbnailUrl =
      `/api/studio/videos/${encodeURIComponent(id)}/thumbnail?key=${encodeURIComponent(key)}`;

    await prisma.video.update({
      where: { id },
      data: { thumbnailUrl },
    });

    // Delete the replaced custom object only after the DB points to the new one.
    if (previousKey && previousKey !== key) {
      try {
        await client.send(new DeleteObjectCommand({
          Bucket: connection.bucketName,
          Key: previousKey,
        }));
      } catch (cleanupError) {
        console.error("[STUDIO_THUMBNAIL_OLD_OBJECT_CLEANUP]", cleanupError);
      }
    }

    // The upload is now committed; do not clean up the new object in finally.
    uploadedKey = undefined;

    return NextResponse.json({ success: true, thumbnailUrl });
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return NextResponse.json(
        { error: "Thumbnail upload request exceeds the permitted size." },
        { status: 413 }
      );
    }

    // If the DB update failed after upload, remove the new orphaned object.
    if (uploadedKey && uploadedBucket && client) {
      try {
        await client.send(new DeleteObjectCommand({
          Bucket: uploadedBucket,
          Key: uploadedKey,
        }));
      } catch (cleanupError) {
        console.error("[STUDIO_THUMBNAIL_ORPHAN_CLEANUP]", cleanupError);
      }
    }

    console.error("[STUDIO_THUMBNAIL_UPLOAD]", error);
    return NextResponse.json(
      { error: "Custom thumbnail upload failed." }, { status: 500 }
    );
  } finally {
    client?.destroy();
  }
}

export async function GET(request: Request, context: Context) {
  let client: ReturnType<typeof createB2Client> | undefined;

  try {
    const { id } = await context.params;

    const video = await prisma.video.findUnique({
      where: { id },
      include: {
        channel: { include: { owner: { select: { id: true } } } },
        storageConnection: true,
      },
    });

    if (
      !video ||
      video.removedAt ||
      !video.storageConnection ||
      video.storageConnection.status !== "VERIFIED" ||
      !video.thumbnailUrl
    ) {
      return new NextResponse("Thumbnail unavailable.", { status: 404 });
    }

    const isPublic =
      video.status === "READY" &&
      video.visibility !== "PRIVATE" &&
      (!video.scheduledAt || video.scheduledAt <= new Date());

    if (!isPublic) {
      const session = await auth.api.getSession({ headers: await headers() });
      const isOwner = session?.user?.id === video.channel.owner.id;

      const admin = session?.user?.id
        ? await prisma.user.findFirst({
            where: { id: session.user.id, role: "ADMIN" },
            select: { id: true },
          })
        : null;

      if (!isOwner && !admin) {
        return new NextResponse("Thumbnail is private.", { status: 403 });
      }
    }

    const key = readStoredThumbnailKey(
      video.thumbnailUrl,
      id,
      video.storageConnection.prefix || "",
      request.url,
    );

    if (!key) {
      return new NextResponse("Thumbnail unavailable.", { status: 404 });
    }

    client = createB2Client(video.storageConnection);
    const result = await client.send(new GetObjectCommand({
      Bucket: video.storageConnection.bucketName,
      Key: key,
    }));

    if (!result.Body) {
      return new NextResponse("Thumbnail unavailable.", { status: 404 });
    }

    const bytes = Buffer.from(await result.Body.transformToByteArray());
    if (bytes.length < 1 || bytes.length > MAX_BYTES) {
      return new NextResponse("Invalid image size.", { status: 415 });
    }

    const detected = detectImage(bytes);
    if (!detected || detected.mime !== result.ContentType) {
      return new NextResponse("Unsupported image.", { status: 415 });
    }

    const responseBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(responseBuffer).set(bytes);

    return new NextResponse(responseBuffer, {
      status: 200,
      headers: {
        "Content-Type": detected.mime,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": isPublic
          ? "public, max-age=300, stale-while-revalidate=60"
          : "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[STUDIO_THUMBNAIL_READ]", error);
    return new NextResponse("Thumbnail unavailable.", { status: 404 });
  } finally {
    client?.destroy();
  }
}
