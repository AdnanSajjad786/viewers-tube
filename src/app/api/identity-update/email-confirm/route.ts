import { isSameOriginRequest } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { consumeIdentityUpdateLimit, getIdentityUpdateUser } from "@/lib/identity-update";
import { hashEmailCode, safeEqualHex } from "@/lib/identity-recovery";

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

    if (!(await consumeIdentityUpdateLimit(request, identity.user.id, "email-confirm"))) {
      return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
    }

    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.session?.id) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    const body = await request.json();
    const code = String(body.code || "").trim();

    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json({ error: "Enter the six-digit verification code." }, { status: 400 });
    }

    const challenge = await prisma.identityUpdateChallenge.findFirst({
      where: {
        userId: identity.user.id,
        accountType: identity.accountType,
        usedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: 5 },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!challenge || !challenge.newEmail) {
      return NextResponse.json({ error: "No valid email-change request was found. Request a new code." }, { status: 400 });
    }

    if (!safeEqualHex(challenge.codeHash, hashEmailCode(code))) {
      await prisma.identityUpdateChallenge.updateMany({
        where: { id: challenge.id, usedAt: null, attempts: { lt: 5 } },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json({ error: "Incorrect verification code." }, { status: 400 });
    }

    const newEmail = challenge.newEmail;

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.identityUpdateChallenge.updateMany({
        where: {
          id: challenge.id,
          userId: identity.user.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
          attempts: { lt: 5 },
        },
        data: { usedAt: new Date() },
      });

      if (claimed.count !== 1) {
        throw new Error("CHALLENGE_ALREADY_USED");
      }

      const duplicate = await tx.user.findFirst({
        where: {
          email: { equals: newEmail, mode: "insensitive" },
          id: { not: identity.user.id },
        },
        select: { id: true },
      });

      if (duplicate) throw new Error("EMAIL_ALREADY_IN_USE");

      await tx.user.update({
        where: { id: identity.user.id },
        data: { email: newEmail, emailVerified: true },
      });

      await tx.session.deleteMany({
        where: {
          userId: identity.user.id,
          id: { not: session.session.id },
        },
      });

      await tx.identityRecoveryAudit.create({
        data: {
          userId: identity.user.id,
          accountType: identity.accountType,
          action: "IDENTITY_EMAIL_CHANGED",
          ipAddress:
            request.headers.get("cf-connecting-ip") ||
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            null,
          userAgent: request.headers.get("user-agent")?.slice(0, 500) || null,
        },
      });
    });

    return NextResponse.json({
      ok: true,
      email: newEmail,
      message: "Your login email has been updated successfully.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "EMAIL_ALREADY_IN_USE") {
      return NextResponse.json({ error: "That email address is already in use." }, { status: 409 });
    }
    return NextResponse.json({ error: "Email verification could not be completed. Request a new code and try again." }, { status: 400 });
  }
}
