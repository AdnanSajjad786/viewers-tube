import { isSameOriginRequest } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { sendIdentityUpdateEmailCode } from "@/lib/email";
import { consumeIdentityUpdateLimit, getIdentityUpdateUser } from "@/lib/identity-update";
import { hashEmailCode, newEmailCode } from "@/lib/identity-recovery";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    if (!request.headers.get("origin") || !isSameOriginRequest(request)) {
      return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }

    const identity = await getIdentityUpdateUser(request);
    if (!identity) {
      return NextResponse.json({ error: "This account is not eligible for identity updates." }, { status: 403 });
    }

    const limited = await consumeIdentityUpdateLimit(
      request, identity.user.id, "email-request",
    );
    if (!limited) {
      return NextResponse.json({ error: "Too many requests. Try again in 15 minutes." }, { status: 429 });
    }

    const body = await request.json();
    const currentPassword = String(body.currentPassword || "");
    const newEmail = String(body.newEmail || "").trim().toLowerCase();
    const confirmEmail = String(body.confirmEmail || "").trim().toLowerCase();

    if (!currentPassword || !newEmail || newEmail !== confirmEmail) {
      return NextResponse.json({ error: "Enter your current password and matching new email addresses." }, { status: 400 });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail) || newEmail.length > 254) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }

    if (newEmail === identity.user.email.toLowerCase()) {
      return NextResponse.json({ error: "The new email must differ from your current email." }, { status: 400 });
    }

    const credential = await prisma.account.findFirst({
      where: { userId: identity.user.id, providerId: "credential" },
      select: { id: true },
    });

    if (!credential) {
      return NextResponse.json({ error: "This account uses an external sign-in provider and cannot change its password here." }, { status: 400 });
    }

    await auth.api.verifyPassword({
      body: { password: currentPassword },
      headers: request.headers,
    });

    const existing = await prisma.user.findFirst({
      where: { email: { equals: newEmail, mode: "insensitive" } },
      select: { id: true },
    });

    if (existing) {
      return NextResponse.json({ error: "That email address is already in use." }, { status: 409 });
    }

    const code = newEmailCode();

    const challenge = await prisma.identityUpdateChallenge.create({
      data: {
        userId: identity.user.id,
        accountType: identity.accountType,
        newEmail,
        codeHash: hashEmailCode(code),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    try {
      await sendIdentityUpdateEmailCode(newEmail, code);
    } catch {
      await prisma.identityUpdateChallenge.update({
        where: { id: challenge.id },
        data: { usedAt: new Date() },
      });
      return NextResponse.json({ error: "Verification email could not be sent. Check the dedicated identity-update SMTP configuration." }, { status: 503 });
    }

    return NextResponse.json({
      ok: true,
      message: "Verification code sent to your new email address. It expires in 15 minutes.",
    });
  } catch {
    return NextResponse.json({ error: "Unable to start the email change. Check your current password and try again." }, { status: 400 });
  }
}
