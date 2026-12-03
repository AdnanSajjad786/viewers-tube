import { NextResponse } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { prisma } from "@/lib/prisma";
import { createB2Client } from "@/lib/b2-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ userId: string }> }
) {
  try {
    const { userId } = await context.params;
    if (!userId || userId.length > 128) {
      return new NextResponse("Not found", { status: 404 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { image: true },
    });

    if (!user?.image) return new NextResponse("Not found", { status: 404 });

    const storedUrl = new URL(user.image, "http://profile-image.local");
    const key = storedUrl.searchParams.get("key");
    if (!key) return new NextResponse("Not found", { status: 404 });

    const connectionId = storedUrl.searchParams.get("connection");
    if (!connectionId) return new NextResponse("Not found", { status: 404 });

    const connection = await prisma.storageConnection.findUnique({
      where: { id: connectionId },
      include: { owner: { select: { role: true } } },
    });
    if (!connection || connection.status !== "VERIFIED" || connection.owner.role !== "ADMIN") {
      return new NextResponse("Not found", { status: 404 });
    }

    const prefix = (connection.prefix || "").replace(/^\/+|\/+$/g, "");
    const allowedPrefix = [
      prefix,
      "profile-images",
      userId,
      "",
    ].filter(Boolean).join("/") + "/";

    if (!key.startsWith(allowedPrefix) || !/\.(png|jpg|webp)$/i.test(key)) {
      return new NextResponse("Not found", { status: 404 });
    }

    const client = createB2Client(connection);
    try {
      const result = await client.send(new GetObjectCommand({
        Bucket: connection.bucketName,
        Key: key,
      }));

      if (!result.Body) return new NextResponse("Not found", { status: 404 });

      const contentType = result.ContentType;
      if (!["image/png", "image/jpeg", "image/webp"].includes(contentType || "")) {
        return new NextResponse("Unsupported image", { status: 415 });
      }

      const bytes = await result.Body.transformToByteArray();
      const responseBuffer = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(responseBuffer).set(bytes);

      return new NextResponse(responseBuffer, {
        status: 200,
        headers: {
          "Content-Type": contentType!,
          "Content-Length": String(bytes.byteLength),
          "Cache-Control": "public, max-age=300, stale-while-revalidate=60",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } finally {
      client.destroy();
    }
  } catch (error) {
    console.error("[PROFILE_IMAGE_READ]", error);
    return new NextResponse("Profile image unavailable", { status: 404 });
  }
}
