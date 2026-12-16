import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStudioLiveUser } from "@/lib/studio-live-auth";
import { decryptStorageSecret } from "@/lib/storage-crypto";
import { liveKitRoomName } from "@/lib/livekit-server";
import { startLiveKitHlsEgress, stopLiveKitHlsEgress } from "@/lib/livekit-egress";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

async function ownedStream(id: string, user: { id: string; role: string }) {
  const stream = await prisma.liveStream.findUnique({
    where: { id },
    select: {
      id: true, streamPath: true, enabled: true, hlsEgressId: true,
      hlsStorageConnectionId: true, hlsObjectPrefix: true,
      channel: { select: { owner: { select: { id: true } } } },
    },
  });
  if (!stream || (user.role !== "ADMIN" && stream.channel.owner.id !== user.id)) return null;
  return stream;
}

export async function GET(_request: Request, context: Context) {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });
  const { id } = await context.params;
  const stream = await ownedStream(id, user);
  if (!stream) return NextResponse.json({ error: "Live stream not found." }, { status: 404 });
  return NextResponse.json({ enabled: Boolean(stream.hlsEgressId), egressId: stream.hlsEgressId, playbackUrl: stream.hlsEgressId ? `/api/live/${encodeURIComponent(id)}/hls/live.m3u8` : null }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(_request: Request, context: Context) {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });
  try {
    const { id } = await context.params;
    const stream = await ownedStream(id, user);
    if (!stream || !stream.enabled) return NextResponse.json({ error: "Enabled live stream not found." }, { status: 404 });
    if (stream.hlsEgressId) return NextResponse.json({ enabled: true, egressId: stream.hlsEgressId, playbackUrl: `/api/live/${encodeURIComponent(id)}/hls/live.m3u8` });

    const ownerId = stream.channel.owner.id;
    const connection = await prisma.storageConnection.findFirst({
      where: { userId: ownerId, provider: "BACKBLAZE_B2", status: "VERIFIED" },
      orderBy: [{ isDefault: "desc" }, { verifiedAt: "desc" }],
      select: { id: true, region: true, bucketName: true, endpoint: true, keyId: true, encryptedApplicationKey: true, prefix: true },
    });
    if (!connection) return NextResponse.json({ error: "The stream owner must have a verified Backblaze B2 storage connection." }, { status: 409 });
    const endpoint = new URL(connection.endpoint);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) return NextResponse.json({ error: "The verified B2 endpoint must be HTTPS." }, { status: 409 });
    const cleanPrefix = (connection.prefix || "viewers-tube").split("/").filter((part) => /^[A-Za-z0-9._-]+$/.test(part) && part !== "." && part !== "..").join("/") || "viewers-tube";
    const objectPrefix = `${cleanPrefix}/${ownerId}/live/${stream.streamPath}`;
    const result = await startLiveKitHlsEgress({
      roomName: liveKitRoomName(stream.streamPath), objectPrefix,
      bucket: connection.bucketName, region: connection.region,
      endpoint: endpoint.toString().replace(/\/$/, ""), accessKey: connection.keyId,
      secret: decryptStorageSecret(connection.encryptedApplicationKey),
    });
    const egressId = typeof result.egress_id === "string" ? result.egress_id : typeof result.egressId === "string" ? result.egressId : "";
    if (!egressId) throw new Error("LiveKit accepted no Egress ID in its response.");
    try {
      await prisma.liveStream.update({
        where: { id },
        data: {
          hlsEgressId: egressId,
          hlsStorageConnectionId: connection.id,
          hlsObjectPrefix: objectPrefix,
          hlsLivePlaylistKey: `${objectPrefix}/live.m3u8`,
        },
      });
    } catch (error) {
      try { await stopLiveKitHlsEgress(egressId); } catch { /* best-effort rollback */ }
      throw error;
    }
    return NextResponse.json({ enabled: true, egressId, playbackUrl: `/api/live/${encodeURIComponent(id)}/hls/live.m3u8` }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start HLS output.";
    console.error("LiveKit HLS start failed:", message);
    return NextResponse.json({ error: message.includes("LIVEKIT_") ? "LiveKit server credentials are not configured correctly." : message }, { status: 502 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });
  try {
    const { id } = await context.params;
    const stream = await ownedStream(id, user);
    if (!stream) return NextResponse.json({ error: "Live stream not found." }, { status: 404 });
    if (stream.hlsEgressId) await stopLiveKitHlsEgress(stream.hlsEgressId);
    await prisma.liveStream.update({ where: { id }, data: { hlsEgressId: null, hlsStorageConnectionId: null, hlsObjectPrefix: null, hlsLivePlaylistKey: null } });
    return NextResponse.json({ enabled: false });
  } catch (error) {
    console.error("LiveKit HLS stop failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not stop HLS output." }, { status: 502 });
  }
}
