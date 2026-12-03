import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStudioLiveUser } from "@/lib/studio-live-auth";
import { encryptLiveSecret } from "@/lib/live-integration-crypto";

function validateTarget(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;

  try {
    const url = new URL(value.trim());
    if (!["rtmp:", "rtmps:"].includes(url.protocol) ||
        !url.hostname || url.username || url.password) return null;

    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local")) return null;

    if (url.port && (!/^\d+$/.test(url.port) ||
        Number(url.port) < 1 || Number(url.port) > 65535)) return null;

    const ipv4 = host.split(".").map(Number);
    if (ipv4.length === 4 && ipv4.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      const [a, b] = ipv4;
      if (a === 0 || a === 10 || a === 127 || a >= 224 ||
          (a === 169 && b === 254) ||
          (a === 172 && b >= 16 && b <= 31) ||
          (a === 192 && b === 168) ||
          (a === 100 && b >= 64 && b <= 127)) return null;
    }

    if (host === "::1" || host.startsWith("fc") ||
        host.startsWith("fd") || host.startsWith("fe80:")) return null;

    return url.toString();
  } catch {
    return null;
  }
}

export async function PUT(request: Request) {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });

  try {
    const body = await request.json() as { targetUrl?: unknown; label?: unknown };
    const target = validateTarget(body.targetUrl);
    if (!target) {
      return NextResponse.json({
        error: "Enter a valid public RTMP or RTMPS destination URL without embedded username/password.",
      }, { status: 400 });
    }

    const label = typeof body.label === "string"
      ? body.label.trim().slice(0, 80) || "OneStream Live"
      : "OneStream Live";

    const encryptedTargetUrl = await encryptLiveSecret(target);

    await prisma.oneStreamConnection.upsert({
      where: { userId: user.id },
      create: { userId: user.id, label, encryptedTargetUrl, enabled: true },
      update: { label, encryptedTargetUrl, enabled: true },
    });

    return NextResponse.json({ success: true, connected: true });
  } catch {
    return NextResponse.json({ error: "Could not save the OneStream destination." }, { status: 500 });
  }
}

export async function DELETE() {
  const user = await getStudioLiveUser();
  if (!user) return NextResponse.json({ error: "Creator or admin sign-in required." }, { status: 401 });

  await prisma.oneStreamConnection.deleteMany({ where: { userId: user.id } });
  await prisma.liveRelay.updateMany({
    where: {
      destination: "ONESTREAM",
      liveStream: { is: { channel: { is: { userId: user.id } } } },
    },
    data: { enabled: false, status: "STOPPED", stoppedAt: new Date() },
  });

  return NextResponse.json({ success: true, connected: false });
}
