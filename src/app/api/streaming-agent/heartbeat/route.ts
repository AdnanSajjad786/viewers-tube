import { NextResponse } from "next/server";
import { authenticateStreamingAgent } from "@/lib/streaming-agent-auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const agent = await authenticateStreamingAgent(request);
  if (!agent) {
    return NextResponse.json({ error: "Invalid or revoked agent credentials." }, { status: 401 });
  }

  const now = new Date();

  const updated = await prisma.streamingAgent.updateMany({
    where: { id: agent.id, userId: agent.userId, disabledAt: null },
    data: { lastSeenAt: now },
  });

  if (!updated.count) {
    return NextResponse.json({ error: "Agent access has been revoked." }, { status: 401 });
  }

  return NextResponse.json({
    success: true,
    serverTime: now.toISOString(),
    agentId: agent.id,
    message: "Heartbeat received.",
  });
}
