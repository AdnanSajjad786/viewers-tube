import { randomBase64Url, sha256Hex } from "@/lib/streaming-agent-crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/api-protection";

const PLATFORMS = ["WINDOWS", "LINUX", "MACOS", "ANDROID"] as const;

export async function POST(request: Request) {
  const rate = checkRateLimit(request.headers, "streaming-agent-pair", 5, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many pairing attempts. Please wait before trying again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfter) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const code = typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
  const deviceName = typeof input.deviceName === "string"
    ? input.deviceName.trim().slice(0, 80) : "";
  const platform = typeof input.platform === "string"
    ? input.platform.toUpperCase() : "";

  if (!/^[A-F0-9]{10}$/.test(code) || !deviceName ||
      !PLATFORMS.includes(platform as typeof PLATFORMS[number])) {
    return NextResponse.json({
      error: "Provide a valid pairing code, device name and supported platform.",
    }, { status: 400 });
  }

  const codeHash = await sha256Hex(code);
  const token = randomBase64Url(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date();

  const agent = await prisma.$transaction(async (tx) => {
    const pairing = await tx.streamingAgentPairingCode.findUnique({
      where: { codeHash },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    if (!pairing || pairing.usedAt || pairing.expiresAt <= now) return null;

    const claimed = await tx.streamingAgentPairingCode.updateMany({
      where: {
        id: pairing.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (claimed.count !== 1) return null;

    return tx.streamingAgent.create({
      data: {
        userId: pairing.userId,
        deviceName,
        platform,
        tokenHash,
        lastSeenAt: now,
      },
      select: { id: true, deviceName: true, platform: true },
    });
  });

  if (!agent) {
    return NextResponse.json({
      error: "Pairing code is invalid, expired or already used.",
    }, { status: 401 });
  }

  return NextResponse.json({
    success: true,
    agent,
    agentToken: token,
    warning: "Save this token securely. It will not be shown again.",
  });
}
