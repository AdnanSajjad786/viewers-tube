import { randomHex, sha256Hex } from "@/lib/streaming-agent-crypto";
import { NextResponse } from "next/server";
import { getStudioLiveUser } from "@/lib/studio-live-auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getStudioLiveUser();
  if (!user) {
    return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });
  }

  const agents = await prisma.streamingAgent.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      deviceName: true,
      platform: true,
      lastSeenAt: true,
      disabledAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json({
    agents: agents.map((agent) => ({
      ...agent,
      online: !!agent.lastSeenAt &&
        Date.now() - agent.lastSeenAt.getTime() < 60_000 &&
        !agent.disabledAt,
    })),
  });
}

export async function POST() {
  const user = await getStudioLiveUser();
  if (!user) {
    return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });
  }

  const now = new Date();
  const pairingCode = (await randomHex(5)).toUpperCase();
  const codeHash = await sha256Hex(pairingCode);
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.streamingAgentPairingCode.updateMany({
      where: { userId: user.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });

    await tx.streamingAgentPairingCode.create({
      data: { userId: user.id, codeHash, expiresAt },
    });
  });

  return NextResponse.json({
    pairingCode,
    expiresAt,
    instructions: "Enter this one-time code in your VIEWERS TUBE streaming agent. It expires in 10 minutes.",
  });
}

export async function DELETE(request: Request) {
  const user = await getStudioLiveUser();
  if (!user) {
    return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A device ID is required." }, { status: 400 });
  }

  const id = typeof body === "object" && body !== null &&
    "id" in body && typeof body.id === "string" ? body.id : "";

  if (!id || id.length > 128) {
    return NextResponse.json({ error: "A valid device ID is required." }, { status: 400 });
  }

  const result = await prisma.streamingAgent.updateMany({
    where: { id, userId: user.id, disabledAt: null },
    data: { disabledAt: new Date() },
  });

  if (!result.count) {
    return NextResponse.json({ error: "Active device not found." }, { status: 404 });
  }

  return NextResponse.json({ success: true, message: "Device access revoked." });
}
