import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStudioLiveUser } from "@/lib/studio-live-auth";

export async function GET() {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });

  const [twitch, manualTwitchKey, oneStream] = await Promise.all([
    prisma.twitchConnection.findUnique({
      where: { userId: user.id },
      select: { twitchLogin: true, displayName: true, connectedAt: true, scopes: true },
    }),
    prisma.twitchManualStreamKey.findUnique({
      where: { userId: user.id },
      select: { userId: true },
    }),
    prisma.oneStreamConnection.findUnique({
      where: { userId: user.id },
      select: { label: true, enabled: true, connectedAt: true },
    }),
  ]);

  return NextResponse.json({
    twitch: {
      connected: !!twitch,
      streamKeyConfigured: !!manualTwitchKey,
      login: twitch?.twitchLogin ?? null,
      displayName: twitch?.displayName ?? null,
      connectedAt: twitch?.connectedAt ?? null,
      streamKeyPermission: twitch?.scopes.includes("channel:read:stream_key") ?? false,
      oauthConfigured: !!(process.env.TWITCH_CLIENT_ID &&
        process.env.TWITCH_CLIENT_SECRET && process.env.TWITCH_REDIRECT_URI),
    },
    oneStream: {
      connected: !!oneStream,
      enabled: oneStream?.enabled ?? false,
      label: oneStream?.label ?? null,
      connectedAt: oneStream?.connectedAt ?? null,
    },
  }, { headers: { "Cache-Control": "private, no-store" } });
}
