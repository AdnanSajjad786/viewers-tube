import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { randomBytes } from "node:crypto";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";
import { notifyUser } from "@/lib/notifications";
import { createStreamSecret } from "@/lib/live-stream-auth";
import { checkRateLimit } from "@/lib/api-protection";


async function getStudioUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return null;
  if (!(await isEligibleStudioUserById(session.user.id))) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true },
  });
  if (!user || !["ADMIN", "CREATOR"].includes(user.role)) return null;
  return user;
}

function publicBase(name: string, protocols: string[]) {
  const value = process.env[name]?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!protocols.includes(url.protocol) || url.username || url.password) return null;
    return url.toString().replace(/\/$/, "");
  } catch { return null; }
}

async function getLivePathNames(): Promise<{
  available: boolean;
  paths: Set<string>;
}> {
  // Never resolve localhost from the deployed Cloudflare Worker: it is the
  // Worker runtime, not the creator's MediaMTX host.
  const configuredBase = process.env.MEDIAMTX_API_URL?.trim();
  const base = (configuredBase || (process.env.NODE_ENV === "development"
    ? "http://127.0.0.1:9997"
    : "")).replace(/\/$/, "");

  if (!base) return { available: false, paths: new Set<string>() };

  try {
    const response = await fetch(`${base}/v3/paths/list`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });

    if (!response.ok) {
      return { available: false, paths: new Set<string>() };
    }

    const data = await response.json() as {
      items?: Array<{ name?: string; ready?: boolean }>;
    };

    return {
      available: true,
      paths: new Set(
        (data.items || [])
          .filter((item) => item.ready && item.name)
          .map((item) => item.name as string)
      ),
    };
  } catch {
    return { available: false, paths: new Set<string>() };
  }
}

export async function GET() {
  try {
    const user = await getStudioUser();
    if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });
    const channel = await prisma.channel.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!channel && user.role !== "ADMIN") return NextResponse.json({ streams: [], message: "Create a creator channel before starting a live stream." });

    const [streams, mediaServer] = await Promise.all([
      prisma.liveStream.findMany({
        where: user.role === "ADMIN" ? {} : { channelId: channel!.id },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, title: true, description: true, streamPath: true, visibility: true, enabled: true, createdAt: true, endedAt: true, hlsEgressId: true, hlsLivePlaylistKey: true },
      }),
      getLivePathNames(),
    ]);

    return NextResponse.json({
      mediaServerStatus: mediaServer.available ? "available" : "unavailable",
      streams: streams.map((stream) => ({
        ...stream,
        createdAt: stream.createdAt.toISOString(),
        endedAt: stream.endedAt?.toISOString() || null,
        isLive: stream.enabled && (mediaServer.paths.has(stream.streamPath) || Boolean(stream.hlsEgressId)),
        playbackUrl: stream.hlsLivePlaylistKey
          ? `/api/live/${encodeURIComponent(stream.id)}/hls/live.m3u8`
          : publicBase("MEDIAMTX_HLS_PUBLIC_URL", ["https:"])
            ? `${publicBase("MEDIAMTX_HLS_PUBLIC_URL", ["https:"])}/${stream.streamPath}/index.m3u8`
            : "",
        hlsEnabled: Boolean(stream.hlsEgressId),
      })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Live stream listing failed:", error);
    return NextResponse.json({ error: "Could not load live streams." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(request.headers, "studio-live-create", 5, 60_000);
    if (!rate.allowed) return NextResponse.json({ error: "Too many live stream creation attempts. Try again shortly." }, { status: 429, headers: { "Retry-After": String(rate.retryAfter) } });
    const user = await getStudioUser();
    if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });
    const channel = await prisma.channel.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!channel) return NextResponse.json({ error: "A creator channel is required to broadcast." }, { status: 403 });
    const rtmpBase = publicBase("MEDIAMTX_RTMP_PUBLIC_URL", ["rtmp:", "rtmps:"]);
    const whipBase = publicBase("MEDIAMTX_WHIP_PUBLIC_URL", ["https:"]);
    const liveKitConfigured = Boolean(process.env.LIVEKIT_URL?.trim() && process.env.LIVEKIT_API_KEY?.trim() && process.env.LIVEKIT_API_SECRET?.trim());
    if (!rtmpBase && !whipBase && !liveKitConfigured) {
      return NextResponse.json({
        error: "Live broadcasting is not configured. Set a public RTMP(S) endpoint for OBS, a public HTTPS WHIP endpoint for browser broadcasting, or both.",
      }, { status: 503 });
    }

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json({ error: "Invalid live stream request." }, { status: 400 });
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Request body must contain valid JSON." }, { status: 400 });
    }

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (body.visibility !== undefined && body.visibility !== "PUBLIC" && body.visibility !== "PRIVATE") {
      return NextResponse.json({ error: "Visibility must be PUBLIC or PRIVATE." }, { status: 400 });
    }
    const visibility = body.visibility === "PRIVATE" ? "PRIVATE" : "PUBLIC";
    if (!title || title.length > 120 || description.length > 2000) {
      return NextResponse.json({ error: "Enter a title up to 120 characters and a description up to 2,000 characters." }, { status: 400 });
    }

    const streamPath = `vt-${randomBytes(12).toString("hex")}`;
    const { secret, hash } = createStreamSecret();
    const stream = await prisma.liveStream.create({
      data: { channelId: channel.id, title, description: description || null, streamPath, streamKeyHash: hash, visibility },
      select: { id: true, title: true, streamPath: true, visibility: true, createdAt: true },
    });

    const publishUrl = liveKitConfigured || !rtmpBase
      ? ""
      : `${rtmpBase}/${streamPath}?user=${encodeURIComponent(streamPath)}&pass=${encodeURIComponent(secret)}`;

    // Notifications are best-effort: a delivery failure must not hide the
    // one-time publishing URL after the stream has already been created.
    try {
      await notifyUser({
        userId: user.id,
        type: "LIVE_STREAM_CREATED",
        title: "Live stream created",
        message: `Your live stream "${stream.title}" has been created and is ready to configure.`,
        href: "/studio?tab=Live",
        preference: "notifyLiveEvents",
      });
    } catch (notificationError) {
      console.warn(
        "Live stream was created, but its notification could not be delivered.",
        notificationError instanceof Error ? notificationError.message : "Unknown notification error"
      );
    }

    return NextResponse.json({
      stream: { ...stream, createdAt: stream.createdAt.toISOString() },
      publishUrl,
      playbackUrl: publicBase("MEDIAMTX_HLS_PUBLIC_URL", ["https:"])
        ? `${publicBase("MEDIAMTX_HLS_PUBLIC_URL", ["https:"])}/${streamPath}/index.m3u8`
        : "",
      watchUrl: `/watch?provider=viewers_tube_live&id=${encodeURIComponent(stream.id)}`,
      capabilities: {
        browser: !!whipBase,
        obs: !!rtmpBase,
        playback: !!publicBase("MEDIAMTX_HLS_PUBLIC_URL", ["https:"]),
      },
      warning: publishUrl
        ? "The OBS publishing URL contains a secret. Copy it now and keep it private. It will not be shown again."
        : "Browser publishing is available. OBS publishing is not configured for this stream.",
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Live stream creation failed:", error);
    return NextResponse.json({ error: "Could not create a live stream." }, { status: 500 });
  }
}
