import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

async function getChannel(videoId: string) {
  return prisma.video.findFirst({
    where: { id: videoId, status: "READY", visibility: { in: ["PUBLIC", "UNLISTED"] }, removedAt: null },
    select: { channelId: true },
  });
}

export async function GET(_request: NextRequest, context: Context) {
  try {
    const { id } = await context.params;
    const video = await getChannel(id);
    if (!video) return NextResponse.json({ error: "Video not available." }, { status: 404 });

    const userId = await currentUser();
    const [count, subscription] = await Promise.all([
      prisma.subscription.count({ where: { channelId: video.channelId } }),
      userId
        ? prisma.subscription.findUnique({
            where: { subscriberId_channelId: { subscriberId: userId, channelId: video.channelId } },
            select: { subscriberId: true },
          })
        : Promise.resolve(null),
    ]);
    return NextResponse.json({ subscribed: Boolean(subscription), subscribers: count });
  } catch {
    return NextResponse.json({ error: "Unable to load subscription." }, { status: 500 });
  }
}

export async function POST(_request: NextRequest, context: Context) {
  try {
    const userId = await currentUser();
    if (!userId) return NextResponse.json({ error: "Sign in to subscribe." }, { status: 401 });

    const { id } = await context.params;
    const video = await getChannel(id);
    if (!video) return NextResponse.json({ error: "Video not available." }, { status: 404 });

    const channel = await prisma.channel.findUnique({ where: { id: video.channelId }, select: { userId: true } });
    if (channel?.userId === userId) return NextResponse.json({ error: "You cannot subscribe to your own channel." }, { status: 400 });

    await prisma.subscription.upsert({
      where: { subscriberId_channelId: { subscriberId: userId, channelId: video.channelId } },
      create: { subscriberId: userId, channelId: video.channelId },
      update: {},
    });
    return NextResponse.json({ subscribed: true });
  } catch {
    return NextResponse.json({ error: "Unable to subscribe." }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: Context) {
  try {
    const userId = await currentUser();
    if (!userId) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const { id } = await context.params;
    const video = await getChannel(id);
    if (!video) return NextResponse.json({ error: "Video not available." }, { status: 404 });

    await prisma.subscription.deleteMany({
      where: { subscriberId: userId, channelId: video.channelId },
    });
    return NextResponse.json({ subscribed: false });
  } catch {
    return NextResponse.json({ error: "Unable to unsubscribe." }, { status: 500 });
  }
}
