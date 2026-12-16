import { AccessToken } from "livekit-server-sdk";

function liveKitConfig() {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) throw new Error("LIVEKIT_NOT_CONFIGURED");
  const parsed = new URL(url);
  if (!["wss:", "ws:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("LIVEKIT_URL_INVALID");
  }
  return {
    httpUrl: url.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/$/, ""),
    apiKey,
    apiSecret,
  };
}

async function egressRequest(method: "StartEgress" | "StopEgress", body: Record<string, unknown>) {
  const config = liveKitConfig();
  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: `viewers-tube-egress-${crypto.randomUUID()}`,
    ttl: "5m",
  });
  token.addGrant({ roomRecord: true });
  const jwt = await token.toJwt();
  const response = await fetch(`${config.httpUrl}/twirp/livekit.Egress/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  try { data = text ? JSON.parse(text) as Record<string, unknown> : {}; } catch { /* sanitized below */ }
  if (!response.ok) {
    const message = typeof data.msg === "string" ? data.msg : typeof data.message === "string" ? data.message : `LiveKit Egress ${method} failed (${response.status}).`;
    throw new Error(message.slice(0, 240));
  }
  return data;
}

export async function startLiveKitHlsEgress(input: {
  roomName: string;
  objectPrefix: string;
  bucket: string;
  region: string;
  endpoint: string;
  accessKey: string;
  secret: string;
}) {
  return egressRequest("StartEgress", {
    room_name: input.roomName,
    template: { layout: "grid" },
    preset: "H264_720P_30",
    outputs: [{
      segments: {
        protocol: "HLS_PROTOCOL",
        filename_prefix: `${input.objectPrefix}/segment`,
        playlist_name: `${input.objectPrefix}/index.m3u8`,
        live_playlist_name: `${input.objectPrefix}/live.m3u8`,
        segment_duration: 2,
      },
    }],
    storage: {
      s3: {
        access_key: input.accessKey,
        secret: input.secret,
        bucket: input.bucket,
        region: input.region,
        endpoint: input.endpoint,
        force_path_style: true,
      },
    },
  });
}

export async function stopLiveKitHlsEgress(egressId: string) {
  if (!egressId || egressId.length > 200) return null;
  return egressRequest("StopEgress", { egress_id: egressId });
}
