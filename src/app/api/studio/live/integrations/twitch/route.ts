import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStudioLiveUser } from "@/lib/studio-live-auth";

export async function DELETE() {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });

  await prisma.twitchConnection.deleteMany({ where: { userId: user.id } });
  await prisma.liveRelay.updateMany({
    where: {
      destination: "TWITCH",
      liveStream: { is: { channel: { is: { userId: user.id } } } },
    },
    data: { enabled: false, status: "STOPPED", stoppedAt: new Date() },
  });

  return NextResponse.json({ success: true, connected: false });
}
