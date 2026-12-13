import { liveKitRoomName, removeLiveKitParticipant } from "@/lib/livekit-server";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/api-protection";

type Context = { params: Promise<{ id: string }> };

async function authorize(streamId: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) return null;
  const stream = await prisma.liveStream.findUnique({
    where: { id: streamId },
    select: { id: true, channel: { select: { userId: true } } },
  });
  if (!stream) return null;
  if (session.user.role !== "ADMIN" && session.user.id !== stream.channel.userId) return null;
  return { userId: session.user.id, stream };
}

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await authorize(id);
    if (!access) return NextResponse.json({ error: "Stream owner or administrator sign-in required." }, { status: 404 });
    const invites = await prisma.liveStreamInvite.findMany({
      where: { streamId: id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, invitedEmail: true, canPublish: true, expiresAt: true, acceptedAt: true, acceptedById: true, revokedAt: true, createdAt: true },
    });
    return NextResponse.json({ invites }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Live invite listing failed:", error);
    return NextResponse.json({ error: "Could not load invitations." }, { status: 500 });
  }
}

export async function POST(request: Request, context: Context) {
  const rate = checkRateLimit(request.headers, "live-invite-create", 10, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: "Too many invitations. Try again shortly." }, { status: 429 });
  try {
    const { id } = await context.params;
    const access = await authorize(id);
    if (!access) return NextResponse.json({ error: "Stream owner or administrator sign-in required." }, { status: 404 });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || Array.isArray(body)) return NextResponse.json({ error: "Invalid invitation request." }, { status: 400 });
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254))
      return NextResponse.json({ error: "Enter a valid invitee email address." }, { status: 400 });
    const hours = typeof body.expiresInHours === "number" && Number.isFinite(body.expiresInHours)
      ? Math.max(1, Math.min(168, Math.floor(body.expiresInHours))) : 24;
    const token = randomBytes(32).toString("hex");
    const invite = await prisma.liveStreamInvite.create({
      data: {
        streamId: id, invitedById: access.userId,
        invitedEmail: email || null,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        canPublish: body.canPublish === true,
        expiresAt: new Date(Date.now() + hours * 60 * 60 * 1000),
      },
      select: { id: true, invitedEmail: true, canPublish: true, expiresAt: true },
    });
    const url = new URL(request.url);
    const inviteUrl = `${url.origin}/watch?familyInvite=${token}&stream=${encodeURIComponent(id)}`;
    return NextResponse.json({ invite, inviteUrl, warning: "Copy this invitation link now. The secret is shown only once." }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Live invite creation failed:", error);
    return NextResponse.json({ error: "Could not create invitation." }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await authorize(id);
    if (!access) return NextResponse.json({ error: "Stream owner or administrator sign-in required." }, { status: 404 });
    const body = await request.json().catch(() => null) as { inviteId?: unknown } | null;
    if (typeof body?.inviteId !== "string") return NextResponse.json({ error: "Invitation ID is required." }, { status: 400 });
    const targetInvite = await prisma.liveStreamInvite.findFirst({
      where: { id: body.inviteId, streamId: id },
      select: {
        acceptedById: true,
        stream: { select: { streamPath: true } },
      },
    });
    const result = await prisma.liveStreamInvite.updateMany({
      where: { id: body.inviteId, streamId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!result.count) return NextResponse.json({ error: "Invitation not found or no longer revocable." }, { status: 404 });
    let participantRemoved = false;
    if (targetInvite?.acceptedById && targetInvite.stream?.streamPath) {
      try {
        await removeLiveKitParticipant(
          liveKitRoomName(targetInvite.stream.streamPath),
          `user-${targetInvite.acceptedById}`,
        );
        participantRemoved = true;
      } catch (removalError) {
        console.warn("Invitation revoked; immediate LiveKit removal failed:", removalError);
      }
    }

    return NextResponse.json({ revoked: true, participantRemoved });
  } catch (error) {
    console.error("Live invite revocation failed:", error);
    return NextResponse.json({ error: "Could not revoke invitation." }, { status: 500 });
  }
}
