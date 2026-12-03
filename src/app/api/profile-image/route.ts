import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createB2Client } from "@/lib/b2-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;

function detectImage(bytes: Buffer) {
  if (bytes.length >= 8 &&
      bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) {
    return { mime: "image/png", ext: "png" };
  }
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (bytes.length >= 12 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in before uploading." }, { status: 401 });
  }

  try {
    const form = await request.formData();
    const file = form.get("image");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose an image first." }, { status: 400 });
    }
    if (file.size < 1 || file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Image must be smaller than 5 MB." }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const detected = detectImage(bytes);
    if (!detected) {
      return NextResponse.json({ error: "Use a valid JPEG, PNG, or WebP image." }, { status: 415 });
    }

    const connection = await prisma.storageConnection.findFirst({
      where: { status: "VERIFIED", owner: { role: "ADMIN" } },
      orderBy: [{ isDefault: "desc" }, { verifiedAt: "desc" }],
    });

    if (!connection) {
      return NextResponse.json({
        error: "Profile image storage is not configured. An administrator must verify a Backblaze B2 connection."
      }, { status: 503 });
    }

    const prefix = (connection.prefix || "").replace(/^\/+|\/+$/g, "");
    const key = [
      prefix,
      "profile-images",
      session.user.id,
      `${randomUUID()}.${detected.ext}`,
    ].filter(Boolean).join("/");

    const client = createB2Client(connection);
    try {
      await client.send(new PutObjectCommand({
        Bucket: connection.bucketName,
        Key: key,
        Body: bytes,
        ContentLength: bytes.length,
        ContentType: detected.mime,
        Metadata: { owner: session.user.id, purpose: "profile-image" },
      }));
    } finally {
      client.destroy();
    }

    // User.image already exists. Store the exact object key in its URL.
    const image = `/api/profile-image/${encodeURIComponent(session.user.id)}?connection=${encodeURIComponent(connection.id)}&key=${encodeURIComponent(key)}`;

    await prisma.user.update({
      where: { id: session.user.id },
      data: { image },
    });

    return NextResponse.json({ success: true, image });
  } catch (error) {
    console.error("[PROFILE_IMAGE_UPLOAD]", error);
    return NextResponse.json({ error: "Profile picture upload failed." }, { status: 500 });
  }
}
