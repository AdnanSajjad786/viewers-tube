import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStudioLiveUser } from "@/lib/studio-live-auth";

type Context = { params: Promise<{ id: string }> };

async function getOwnedStream(id: string, userId: string, role: string) {
  const stream = await prisma.liveStream.findUnique({
    where: { id },
    include: { channel: { select: { owner: { select: { id: true } } } } },
  });

  if (!stream || (role !== "ADMIN" && stream.channel.owner.id !== userId)) return null;
  return stream;
}

export async function GET(_request: Request, context: Context) {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });

  const { id } = await context.params;
  const stream = await getOwnedStream(id, user.id, user.role);
  if (!stream) return NextResponse.json({ error: "Live stream not found." }, { status: 404 });

  const relays = await prisma.liveRelay.findMany({
    where: { liveStreamId: id },
    select: {
      destination: true, status: true, enabled: true,
      attempts: true, lastError: true, startedAt: true, stoppedAt: true,
    },
  });

  return NextResponse.json({ relays });
}

export async function PUT(request: Request, context: Context) {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });

  const { id } = await context.params;
  const stream = await getOwnedStream(id, user.id, user.role);
  if (!stream) return NextResponse.json({ error: "Live stream not found." }, { status: 404 });
  if (!stream.enabled) return NextResponse.json({ error: "This live stream has been stopped." }, { status: 409 });
  if (stream.visibility !== "PUBLIC") return NextResponse.json({ error: "External relaying is currently limited to public streams." }, { status: 400 });

  try {
    const body = await request.json() as { destination?: unknown; enabled?: unknown };
    const destination = body.destination;
    if (destination !== "TWITCH" && destination !== "ONESTREAM") {
      return NextResponse.json({ error: "Invalid relay destination." }, { status: 400 });
    }
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json({ error: "An explicit enabled or stopped value is required." }, { status: 400 });
    }

    if (body.enabled) {
      let authorized = false;

      if (destination === "TWITCH") {
        const [manualKey, connection] = await Promise.all([
          prisma.twitchManualStreamKey.findUnique({
            where: { userId: stream.channel.owner.id },
            select: { userId: true },
          }),
          prisma.twitchConnection.findUnique({
            where: { userId: stream.channel.owner.id },
            select: { id: true, scopes: true },
          }),
        ]);

        authorized = Boolean(manualKey) ||
          Boolean(connection?.scopes.includes("channel:read:stream_key"));
      } else {
        const connection = await prisma.oneStreamConnection.findUnique({
          where: { userId: stream.channel.owner.id },
          select: { id: true, enabled: true },
        });
        authorized = Boolean(connection?.enabled);
      }

      if (!authorized) {
        return NextResponse.json({ error: `${destination} is not connected or lacks required permissions.` }, { status: 409 });
      }
    }

    const relay = await prisma.liveRelay.upsert({
      where: { liveStreamId_destination: { liveStreamId: id, destination } },
      create: {
        liveStreamId: id,
        destination,
        enabled: body.enabled,
        status: body.enabled ? "IDLE" : "STOPPED",
        stoppedAt: body.enabled ? null : new Date(),
        lastError: null,
      },
      update: {
        enabled: body.enabled,
        status: body.enabled ? "IDLE" : "STOPPED",
        stoppedAt: body.enabled ? null : new Date(),
        lastError: null,
      },
      select: {
        destination: true, enabled: true, status: true, attempts: true,
      },
    });

    return NextResponse.json({ success: true, relay });
  } catch {
    return NextResponse.json({ error: "Could not update the relay setting." }, { status: 500 });
  }
}
