import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { auth } from "@/lib/auth";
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
    const stream = await prisma.liveStream.findUnique({
      where: { id },
      select: {
        id: true,
        streamPath: true,
        title: true,
        visibility: true,
        enabled: true,
        channel: { select: { name: true, userId: true } },
      },
    });
    if (!stream || !stream.enabled) {
      return NextResponse.json({ error: "Live stream is unavailable." }, { status: 404 });
    }

    let canPublish = false;
    let canChat = false;
    let identity = `viewer-${randomUUID()}`;

    if (stream.visibility === "PRIVATE") {
      const session = await auth.api.getSession({ headers: await headers() });
      const viewerId = session?.user?.id;
      const isOwner = Boolean(viewerId && viewerId === stream.channel.userId);
      const isAdmin = session?.user?.role === "ADMIN";

      const acceptedInvite = viewerId && !isOwner && !isAdmin
        ? await prisma.liveStreamInvite.findFirst({
            where: {
              streamId: stream.id,
              acceptedById: viewerId,
              acceptedAt: { not: null },
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
            select: { canPublish: true },
          })
        : null;

      if (!isOwner && !isAdmin && !acceptedInvite) {
        return NextResponse.json({ error: "This private stream requires an accepted family invitation." }, { status: 404 });
      }
      canChat = true;

      if (viewerId) identity = `user-${viewerId}`;
      canPublish = acceptedInvite?.canPublish === true;
    }

    const credentials = await createLiveKitToken({
      room: liveKitRoomName(stream.streamPath),
      identity,
      name: "VIEWERS TUBE viewer",
      canPublish,
      canPublishData: canChat,
    });
    return NextResponse.json({ ...credentials, canPublish, canChat, stream: { title: stream.title, channelName: stream.channel.name } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "LIVEKIT_NOT_CONFIGURED" || message === "LIVEKIT_URL_INVALID") return NextResponse.json({ error: "LiveKit playback is not configured on this platform yet." }, { status: 503 });
    console.error("LiveKit viewer token failed:", error);
    return NextResponse.json({ error: "Could not authorize live playback." }, { status: 500 });
  }
}
