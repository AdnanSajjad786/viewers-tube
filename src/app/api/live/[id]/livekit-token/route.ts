import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/api-protection";
import { createLiveKitToken, liveKitRoomName } from "@/lib/livekit-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const rate = checkRateLimit(request.headers, "livekit-viewer-token", 30, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: "Too many playback requests. Try again shortly." }, { status: 429, headers: { "Retry-After": String(rate.retryAfter), "Cache-Control": "no-store" } });
  try {
    const { id } = await context.params;
    if (!id || id.length > 180) return NextResponse.json({ error: "Live stream not found." }, { status: 404 });
    const stream = await prisma.liveStream.findUnique({ where: { id }, select: { id: true, streamPath: true, title: true, visibility: true, enabled: true, channel: { select: { name: true } } } });
    if (!stream || !stream.enabled || stream.visibility !== "PUBLIC") return NextResponse.json({ error: "Live stream is unavailable." }, { status: 404 });
    const credentials = await createLiveKitToken({ room: liveKitRoomName(stream.streamPath), identity: `viewer-${randomUUID()}`, name: "VIEWERS TUBE viewer", canPublish: false });
    return NextResponse.json({ ...credentials, stream: { title: stream.title, channelName: stream.channel.name } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "LIVEKIT_NOT_CONFIGURED" || message === "LIVEKIT_URL_INVALID") return NextResponse.json({ error: "LiveKit playback is not configured on this platform yet." }, { status: 503 });
    console.error("LiveKit viewer token failed:", error);
    return NextResponse.json({ error: "Could not authorize live playback." }, { status: 500 });
  }
}
