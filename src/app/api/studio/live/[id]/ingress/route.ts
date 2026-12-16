import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStudioLiveUser } from "@/lib/studio-live-auth";
import {
  liveKitIngressClient,
  IngressInput,
  liveKitIngressName,
  liveKitIngressRoom,
} from "@/lib/livekit-ingress";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

async function ownedStream(id: string) {
  const user = await getStudioLiveUser();
  if (!user) return { response: NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 }) };

  const stream = await prisma.liveStream.findUnique({
    where: { id },
    select: {
      id: true, title: true, streamPath: true, enabled: true, visibility: true,
      channel: { select: { owner: { select: { id: true } } } },
    },
  });

  if (!stream || (user.role !== "ADMIN" && stream.channel.owner.id !== user.id)) {
    return { response: NextResponse.json({ error: "Live stream not found." }, { status: 404 }) };
  }
  if (!stream.enabled) {
    return { response: NextResponse.json({ error: "This stream has been stopped." }, { status: 409 }) };
  }
  return { user, stream };
}

function publicIngress(info: {
  ingressId?: string; inputType?: number; url?: string; streamKey?: string;
  state?: { status?: number; error?: string };
}) {
  return {
    ingressId: info.ingressId ?? "",
    url: info.url ?? "",
    streamKey: info.streamKey ?? "",
    state: info.state?.status ?? 0,
    error: info.state?.error ?? "",
  };
}

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await ownedStream(id);
    if ("response" in access) return access.response;

    const roomName = liveKitIngressRoom(access.stream.streamPath);
    const client = liveKitIngressClient();
    const items = await client.listIngress({ roomName });
    const rtmpName = liveKitIngressName(id, "rtmp");
    const whipName = liveKitIngressName(id, "whip");
    return NextResponse.json({
      configured: true,
      rtmp: items.find((x) => x.name === rtmpName) ? publicIngress(items.find((x) => x.name === rtmpName)!) : null,
      whip: items.find((x) => x.name === whipName) ? publicIngress(items.find((x) => x.name === whipName)!) : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "LIVEKIT_NOT_CONFIGURED" || code === "LIVEKIT_URL_INVALID") {
      return NextResponse.json({ error: "LiveKit server credentials are not configured correctly." }, { status: 503 });
    }
    console.error("LiveKit ingress status failed:", error);
    return NextResponse.json({ error: "Could not load managed streaming endpoints." }, { status: 502 });
  }
}

export async function POST(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await ownedStream(id);
    if ("response" in access) return access.response;

    const client = liveKitIngressClient();
    const roomName = liveKitIngressRoom(access.stream.streamPath);
    const [current,] = await Promise.all([client.listIngress({ roomName })]);
    const specs = [
      { kind: "rtmp" as const, input: IngressInput.RTMP_INPUT, name: liveKitIngressName(id, "rtmp"), identity: `ingress-rtmp-${id}` },
      { kind: "whip" as const, input: IngressInput.WHIP_INPUT, name: liveKitIngressName(id, "whip"), identity: `ingress-whip-${id}` },
    ];

    const results = await Promise.all(specs.map(async (spec) => {
      const existing = current.find((item) => item.name === spec.name);
      const info = existing ?? await client.createIngress(spec.input, {
        name: spec.name,
        roomName,
        participantIdentity: spec.identity,
        participantName: `${access.stream.title} (${spec.kind.toUpperCase()})`.slice(0, 80),
        enableTranscoding: true,
        enabled: true,
      });
      return { kind: spec.kind, ...publicIngress(info) };
    }));

    return NextResponse.json({
      success: true,
      warning: "Keep the returned stream keys private. These are managed LiveKit Cloud ingress endpoints; public playback still requires an HLS egress destination and player configuration.",
      rtmp: results.find((x) => x.kind === "rtmp") ?? null,
      whip: results.find((x) => x.kind === "whip") ?? null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "LIVEKIT_NOT_CONFIGURED" || code === "LIVEKIT_URL_INVALID") {
      return NextResponse.json({ error: "LiveKit server credentials are not configured correctly." }, { status: 503 });
    }
    console.error("LiveKit ingress provisioning failed:", error);
    return NextResponse.json({
      error: "Could not provision LiveKit ingress. Confirm that Ingress is enabled for this LiveKit project and that the API key has ingress-admin permission.",
    }, { status: 502 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await ownedStream(id);
    if ("response" in access) return access.response;

    const client = liveKitIngressClient();
    const items = await client.listIngress({ roomName: liveKitIngressRoom(access.stream.streamPath) });
    const names = new Set([liveKitIngressName(id, "rtmp"), liveKitIngressName(id, "whip")]);
    const matches = items.filter((item) => item.name && names.has(item.name));
    await Promise.all(matches.map((item) => client.deleteIngress(item.ingressId)));
    return NextResponse.json({ success: true, deleted: matches.length });
  } catch (error) {
    console.error("LiveKit ingress deletion failed:", error);
    return NextResponse.json({ error: "Could not remove managed streaming endpoints." }, { status: 502 });
  }
}
