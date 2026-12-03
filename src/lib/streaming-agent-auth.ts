import { sha256Hex } from "@/lib/streaming-agent-crypto";
import { prisma } from "@/lib/prisma";

export async function hashStreamingAgentToken(token: string) {
  return sha256Hex(token);
}

export async function authenticateStreamingAgent(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]{40,100})$/);
  if (!match) return null;

  const tokenHash = await hashStreamingAgentToken(match[1]);

  return prisma.streamingAgent.findFirst({
    where: { tokenHash, disabledAt: null },
    select: { id: true, userId: true, deviceName: true, platform: true },
  });
}
