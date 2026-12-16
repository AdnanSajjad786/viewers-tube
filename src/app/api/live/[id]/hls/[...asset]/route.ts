import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { posix as path } from "node:path";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createB2Client } from "@/lib/b2-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string; asset: string[] }> };

function safeAsset(parts: string[]) {
  if (!parts.length || parts.length > 8) return null;
  const clean: string[] = [];
  for (const raw of parts) {
    let part: string;
    try { part = decodeURIComponent(raw); } catch { return null; }
    if (!part || part === "." || part === ".." || part.includes("/") || part.includes("\\") || !/^[A-Za-z0-9._-]{1,180}$/.test(part)) return null;
    clean.push(part);
  }
  return clean.join("/");
}

async function canViewPrivate(streamId: string, ownerId: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  const viewerId = session?.user?.id;
  if (!viewerId) return false;
  if (viewerId === ownerId || session.user.role === "ADMIN") return true;
  const invite = await prisma.liveStreamInvite.findFirst({
    where: { streamId, acceptedById: viewerId, acceptedAt: { not: null }, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return Boolean(invite);
}

function rewritePlaylist(text: string, streamId: string, objectPrefix: string, currentAsset: string) {
  const baseDir = path.dirname(currentAsset);
  const routeFor = (raw: string) => {
    const value = raw.trim();
    if (!value || value.startsWith("data:") || /^https?:\/\//i.test(value)) return value;
    const withoutQuery = value.split(/[?#]/, 1)[0];
    let relative = withoutQuery.startsWith(`${objectPrefix}/`)
      ? withoutQuery.slice(objectPrefix.length + 1)
      : path.normalize(path.join(baseDir === "." ? "" : baseDir, withoutQuery));
    relative = relative.replace(/^\.\//, "");
    if (relative.startsWith("../") || relative === ".." || relative.includes("\\")) return "";
    const encoded = relative.split("/").map(encodeURIComponent).join("/");
    const suffix = value.slice(withoutQuery.length);
    return `/api/live/${encodeURIComponent(streamId)}/hls/${encoded}${suffix}`;
  };
  return text.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (!trimmed.startsWith("#")) return routeFor(trimmed);
    return line.replace(/URI="([^"]+)"/g, (_match, uri: string) => `URI="${routeFor(uri)}"`);
  }).join("\n");
}

export async function GET(_request: Request, context: Context) {
  try {
    const { id, asset: assetParts } = await context.params;
    const asset = safeAsset(assetParts || []);
    if (!id || id.length > 180 || !asset) return NextResponse.json({ error: "HLS asset not found." }, { status: 404 });
    const stream = await prisma.liveStream.findUnique({
      where: { id },
      select: {
        id: true, enabled: true, visibility: true, hlsEgressId: true,
        hlsObjectPrefix: true, hlsStorageConnectionId: true,
        channel: { select: { userId: true } },
        hlsStorageConnection: {
          select: { id: true, userId: true, provider: true, status: true, region: true, bucketName: true, endpoint: true, keyId: true, encryptedApplicationKey: true },
        },
      },
    });
    if (!stream || !stream.enabled || !stream.hlsEgressId || !stream.hlsObjectPrefix || !stream.hlsStorageConnection || stream.hlsStorageConnection.status !== "VERIFIED" || stream.hlsStorageConnection.provider !== "BACKBLAZE_B2" || stream.hlsStorageConnection.userId !== stream.channel.userId) {
      return NextResponse.json({ error: "HLS stream is unavailable." }, { status: 404 });
    }
    if (stream.visibility === "PRIVATE" && !(await canViewPrivate(stream.id, stream.channel.userId))) {
      return NextResponse.json({ error: "HLS stream is unavailable." }, { status: 404 });
    }
    const connection = stream.hlsStorageConnection;
    const client = createB2Client(connection);
    const objectKey = `${stream.hlsObjectPrefix}/${asset}`;
    const result = await client.send(new GetObjectCommand({ Bucket: connection.bucketName, Key: objectKey }));
    if (!result.Body) return NextResponse.json({ error: "HLS asset is not ready yet." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    const bytes = await result.Body.transformToByteArray();
    const isPlaylist = asset.toLowerCase().endsWith(".m3u8");
    const headersOut = new Headers({
      "Cache-Control": isPlaylist ? "no-store" : stream.visibility === "PUBLIC" ? "public, max-age=30" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Type": isPlaylist ? "application/vnd.apple.mpegurl; charset=utf-8" : asset.endsWith(".ts") ? "video/mp2t" : asset.endsWith(".m4s") ? "video/iso.segment" : asset.endsWith(".mp4") ? "video/mp4" : "application/octet-stream",
    });
    if (isPlaylist) {
      const playlist = new TextDecoder().decode(bytes);
      return new Response(rewritePlaylist(playlist, id, stream.hlsObjectPrefix, asset), { status: 200, headers: headersOut });
    }
    return new Response(Buffer.from(bytes), { status: 200, headers: headersOut });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    if (/NoSuchKey|NotFound|404/i.test(message)) return NextResponse.json({ error: "HLS asset is not ready yet." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    console.error("HLS asset proxy failed:", message);
    return NextResponse.json({ error: "Could not load HLS media." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
