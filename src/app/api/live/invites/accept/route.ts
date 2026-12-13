import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { createHash } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/api-protection";

export async function POST(request: Request) {
  const rate = checkRateLimit(request.headers, "live-invite-accept", 10, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: "Too many attempts. Try again shortly." }, { status: 429 });
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) return NextResponse.json({ error: "Sign in before accepting a family invitation." }, { status: 401 });
    const body = await request.json().catch(() => null) as { token?: unknown } | null;
    if (typeof body?.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token))
      return NextResponse.json({ error: "Invalid invitation." }, { status: 400 });

    const tokenHash = createHash("sha256").update(body.token).digest("hex");
    const invite = await prisma.liveStreamInvite.findUnique({
      where: { tokenHash },
      select: {
        id: true, streamId: true, invitedEmail: true, canPublish: true,
        expiresAt: true, acceptedAt: true, acceptedById: true, revokedAt: true,
        stream: { select: { enabled: true, visibility: true } },
      },
    });
    if (!invite || invite.revokedAt || invite.expiresAt <= new Date() ||
        !invite.stream.enabled || invite.stream.visibility !== "PRIVATE")
      return NextResponse.json({ error: "Invitation is invalid, expired, revoked, or unavailable." }, { status: 404 });
    if (invite.invitedEmail) {
      const account = await prisma.user.findUnique({ where: { id: session.user.id }, select: { email: true, emailVerified: true } });
      if (!account?.emailVerified || account.email.toLowerCase() !== invite.invitedEmail)
        return NextResponse.json({ error: "Sign in with the verified email address this invitation was sent to." }, { status: 403 });
    }
    if (invite.acceptedAt && invite.acceptedById !== session.user.id)
      return NextResponse.json({ error: "This invitation has already been accepted." }, { status: 409 });
    if (!invite.acceptedAt) {
      const result = await prisma.liveStreamInvite.updateMany({
        where: { id: invite.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date(), acceptedById: session.user.id },
      });
      if (!result.count) return NextResponse.json({ error: "Invitation has already been used or is no longer valid." }, { status: 409 });
    }
    return NextResponse.json({ accepted: true, streamId: invite.streamId, canPublish: invite.canPublish }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Live invite acceptance failed:", error);
    return NextResponse.json({ error: "Could not accept invitation." }, { status: 500 });
  }
}
