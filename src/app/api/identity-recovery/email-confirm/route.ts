import { isSameOriginRequest } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auditRecovery, getRecoverySession, hashEmailCode, RecoveryAccountType, safeEqualHex, recoveryCookieName } from "@/lib/identity-recovery";

export async function POST(request: NextRequest) {
  // Browser-facing identity endpoint: reject missing or cross-origin requests.
  const origin = request.headers.get("origin");
  if (!origin || origin === "null" || !isSameOriginRequest(request)) {
    return new Response("Forbidden", {
      status: 403,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  }


  const body = await request.json().catch(() => ({}));
  const type = body.accountType as RecoveryAccountType;
  if (type !== "ADMIN" && type !== "CREATOR") return NextResponse.json({ error: "Invalid recovery type." }, { status: 400 });
  const recovery = await getRecoverySession(request, type);
  if (!recovery) return NextResponse.json({ error: "Your recovery session is missing or expired. Start recovery again." }, { status: 401 });
  const challengeId = typeof body.challengeId === "string" ? body.challengeId : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!challengeId || !/^\d{6}$/.test(code)) return NextResponse.json({ error: "Enter the six-digit verification code." }, { status: 400 });
  const challenge = await prisma.identityRecoveryChallenge.findFirst({
    where: { id: challengeId, userId: recovery.userId, accountType: type, usedAt: null, expiresAt: { gt: new Date() } },
  });
  if (!challenge) {
    await auditRecovery(request, { userId: recovery.userId, accountType: type, action: "REPLACEMENT_EMAIL_CODE_REJECTED" });
    return NextResponse.json({ error: "The verification code is invalid or expired." }, { status: 400 });
  }
  const attempt = await prisma.identityRecoveryChallenge.updateMany({
    where: { id: challenge.id, usedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: 5 } },
    data: { attempts: { increment: 1 } },
  });
  if (attempt.count !== 1 || !safeEqualHex(challenge.codeHash, hashEmailCode(code))) {
    await auditRecovery(request, { userId: recovery.userId, accountType: type, action: "REPLACEMENT_EMAIL_CODE_REJECTED" });
    return NextResponse.json({ error: "The verification code is invalid, expired, or the attempt limit was reached." }, { status: 400 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      const currentUser = await tx.user.findUnique({ where: { id: recovery.userId }, select: { id: true, role: true, signupType: true, creatorApplicationStatus: true } });
      if (!currentUser || (type === "ADMIN" ? currentUser.role !== "ADMIN" : !(currentUser.role === "CREATOR" || (currentUser.signupType === "CREATOR" && currentUser.creatorApplicationStatus === "PENDING")))) {
        throw new Error("ACCOUNT_ROLE_CHANGED");
      }
      const duplicate = await tx.user.findUnique({ where: { email: challenge.newEmail }, select: { id: true } });
      if (duplicate && duplicate.id !== recovery.userId) throw new Error("EMAIL_ALREADY_IN_USE");
      const claimed = await tx.identityRecoveryChallenge.updateMany({ where: { id: challenge.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (claimed.count !== 1) throw new Error("CHALLENGE_ALREADY_USED");
      await tx.user.update({ where: { id: recovery.userId }, data: { email: challenge.newEmail, emailVerified: true } });
      await tx.session.deleteMany({ where: { userId: recovery.userId } });
      await tx.identityRecoverySession.updateMany({ where: { userId: recovery.userId, accountType: type, usedAt: null }, data: { usedAt: new Date() } });
      await tx.identityRecoveryAudit.create({ data: { userId: recovery.userId, accountType: type, action: "ACCOUNT_EMAIL_CHANGED" } });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const userMessage = message === "EMAIL_ALREADY_IN_USE" ? "That email address is already in use." : "The email change could not be completed. Please start recovery again.";
    return NextResponse.json({ error: userMessage }, { status: 409 });
  }

  const response = NextResponse.json({ ok: true, message: "Your email address has been changed and verified. All previous login sessions were signed out. Sign in using the new email and your existing password." });
  response.cookies.set(recoveryCookieName(type), "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
  return response;
}
