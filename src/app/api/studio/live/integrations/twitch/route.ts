import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStudioLiveUser } from "@/lib/studio-live-auth";
import { encryptLiveSecret } from "@/lib/live-integration-crypto";

export async function PUT(request: Request) {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });

  try {
    const body = await request.json() as { streamKey?: unknown };
    const streamKey = typeof body.streamKey === "string" ? body.streamKey.trim() : "";
    if (!/^[A-Za-z0-9:_-]{8,256}$/.test(streamKey)) {
      return NextResponse.json({ error: "Enter a valid Twitch stream key." }, { status: 400 });
    }

    await prisma.twitchManualStreamKey.upsert({
      where: { userId: user.id },
      create: { userId: user.id, encryptedStreamKey: await encryptLiveSecret(streamKey) },
      update: { encryptedStreamKey: await encryptLiveSecret(streamKey) },
    });
    return NextResponse.json({ success: true, streamKeyConfigured: true }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Could not securely save the Twitch stream key." }, { status: 400 });
  }
}

export async function DELETE() {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });

  await prisma.twitchConnection.deleteMany({ where: { userId: user.id } });
  await prisma.twitchManualStreamKey.deleteMany({ where: { userId: user.id } });
  await prisma.liveRelay.updateMany({
    where: {
      destination: "TWITCH",
      liveStream: { is: { channel: { is: { userId: user.id } } } },
    },
    data: { enabled: false, status: "STOPPED", stoppedAt: new Date() },
  });

  return NextResponse.json({ success: true, connected: false });
}
