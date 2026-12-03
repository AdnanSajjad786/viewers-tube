import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getStudioLiveUser } from "@/lib/studio-live-auth";
import { createLiveKitToken, liveKitRoomName } from "@/lib/livekit-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  try {
    const user = await getStudioLiveUser();
    if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });
    const { id } = await context.params;
    if (!id || id.length > 180) return NextResponse.json({ error: "Live stream is unavailable." }, { status: 404 });
    const stream = await prisma.liveStream.findUnique({ where: { id }, select: { id: true, streamPath: true, title: true, enabled: true, channel: { select: { owner: { select: { id: true } } } } } });
    if (!stream || !stream.enabled) return NextResponse.json({ error: "Live stream is unavailable." }, { status: 404 });
    if (user.role !== "ADMIN" && stream.channel.owner.id !== user.id) return NextResponse.json({ error: "You can publish only to your own stream." }, { status: 403 });
    const credentials = await createLiveKitToken({ room: liveKitRoomName(stream.streamPath), identity: `creator-${user.id}-${randomUUID()}`, name: stream.title, canPublish: true });
    return NextResponse.json(credentials, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "LIVEKIT_NOT_CONFIGURED" || message === "LIVEKIT_URL_INVALID") return NextResponse.json({ error: "LiveKit is not configured correctly on the server." }, { status: 503 });
    console.error("LiveKit creator token failed:", error);
    return NextResponse.json({ error: "Could not authorize LiveKit publishing." }, { status: 500 });
  }
}
