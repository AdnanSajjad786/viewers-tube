import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

function config() {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) throw new Error("LIVEKIT_NOT_CONFIGURED");
  const parsed = new URL(url);
  if (!["wss:", "ws:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error("LIVEKIT_URL_INVALID");
  return { url: url.replace(/\/$/, ""), apiKey, apiSecret };
}

export async function createLiveKitToken(input: { room: string; identity: string; name: string; canPublish: boolean; canPublishData?: boolean }) {
  const { url, apiKey, apiSecret } = config();
  const token = new AccessToken(apiKey, apiSecret, { identity: input.identity, name: input.name.slice(0, 80), ttl: "10m" });
  token.addGrant({ roomJoin: true, room: input.room, canSubscribe: true, canPublish: input.canPublish, canPublishData: input.canPublishData ?? input.canPublish });
  return { url, token: await token.toJwt() };
}

export function liveKitRoomName(streamPath: string) { return `viewers-tube-${streamPath}`; }


export async function removeLiveKitParticipant(room: string, identity: string) {
  const { url, apiKey, apiSecret } = config();
  const httpUrl = url.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
  const roomService = new RoomServiceClient(httpUrl, apiKey, apiSecret);
  await roomService.removeParticipant(room, identity);
}
