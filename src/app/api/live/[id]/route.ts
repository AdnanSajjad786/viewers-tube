import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

function getPublicHlsBase() {
  const value = process.env.MEDIAMTX_HLS_PUBLIC_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** Public, read-only metadata for an enabled public live broadcast. */
export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    if (!id || id.length > 180) {
      return NextResponse.json({ error: "Live stream not found." }, { status: 404 });
    }

    const stream = await prisma.liveStream.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        description: true,
        streamPath: true,
        hlsLivePlaylistKey: true,
        visibility: true,
        enabled: true,
        channel: { select: { name: true, slug: true } },
      },
    });

    // Do not disclose private, disabled, or nonexistent stream metadata.
    if (!stream || !stream.enabled || stream.visibility !== "PUBLIC") {
      return NextResponse.json({ error: "Live stream is unavailable." }, { status: 404 });
    }

    const hlsBase = getPublicHlsBase();
    const playbackUrl = stream.hlsLivePlaylistKey
      ? `/api/live/${encodeURIComponent(stream.id)}/hls/live.m3u8`
      : hlsBase ? `${hlsBase}/${stream.streamPath}/index.m3u8` : "";
    if (!playbackUrl) {
      return NextResponse.json(
        { error: "Live playback is not configured on this platform yet." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json({
      stream: {
        id: stream.id,
        title: stream.title,
        description: stream.description,
        channelName: stream.channel.name,
        channelSlug: stream.channel.slug,
      },
      playbackUrl,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Public live stream lookup failed:", error);
    return NextResponse.json({ error: "Could not load this live stream." }, { status: 500 });
  }
}
