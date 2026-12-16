import { IngressClient, IngressInput } from "livekit-server-sdk";

function getConfig() {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) throw new Error("LIVEKIT_NOT_CONFIGURED");
  const parsed = new URL(url);
  if (!["wss:", "ws:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("LIVEKIT_URL_INVALID");
  }
  const host = url.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/$/, "");
  return { host, apiKey, apiSecret };
}

export function liveKitIngressClient() {
  const { host, apiKey, apiSecret } = getConfig();
  return new IngressClient(host, apiKey, apiSecret);
}

export { IngressInput };

export function liveKitIngressRoom(streamPath: string) {
  return `viewers-tube-${streamPath}`;
}

export function liveKitIngressName(streamId: string, kind: "rtmp" | "whip") {
  return `viewers-tube-${streamId}-${kind}`.slice(0, 120);
}
