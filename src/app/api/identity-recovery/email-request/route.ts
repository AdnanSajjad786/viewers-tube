import { isSameOriginRequest } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auditRecovery, consumeRateLimit, getRecoverySession, hashEmailCode, newEmailCode, RecoveryAccountType } from "@/lib/identity-recovery";
import { sendIdentityRecoveryCode } from "@/lib/email";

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
  const email = typeof body.newEmail === "string" ? body.newEmail.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid replacement email address." }, { status: 400 });
  if (!(await consumeRateLimit(request, email, type))) {
    await auditRecovery(request, { userId: recovery.userId, accountType: type, action: "EMAIL_CHANGE_RATE_LIMITED" });
    return NextResponse.json({ error: "Too many verification requests. Wait 15 minutes before trying again." }, { status: 429 });
  }
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing && existing.id !== recovery.userId) return NextResponse.json({ error: "That email address is already associated with another account." }, { status: 409 });
  const currentAccount = await prisma.user.findUnique({ where: { id: recovery.userId }, select: { email: true } });
  if (!currentAccount) return NextResponse.json({ error: "The account could not be found." }, { status: 404 });
  if (email === currentAccount.email.toLowerCase()) {
    return NextResponse.json({ error: "Enter a different email address." }, { status: 400 });
  }

  const code = newEmailCode();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await prisma.identityRecoveryChallenge.updateMany({
    where: { userId: recovery.userId, accountType: type, usedAt: null }, data: { usedAt: new Date() },
  });
  const challenge = await prisma.identityRecoveryChallenge.create({
    data: { userId: recovery.userId, accountType: type, newEmail: email, codeHash: hashEmailCode(code), expiresAt },
  });
  try {
    await sendIdentityRecoveryCode(email, code, type);
  } catch {
    await prisma.identityRecoveryChallenge.update({ where: { id: challenge.id }, data: { usedAt: new Date() } });
    await auditRecovery(request, { userId: recovery.userId, accountType: type, action: "REPLACEMENT_EMAIL_DELIVERY_FAILED" });
    return NextResponse.json({ error: "The independent recovery email provider is not configured or could not deliver the code. Your existing account email has not changed." }, { status: 503 });
  }
  await auditRecovery(request, { userId: recovery.userId, accountType: type, action: "REPLACEMENT_EMAIL_CODE_SENT" });
  return NextResponse.json({ ok: true, challengeId: challenge.id, message: "A verification code was sent to the replacement email. It expires in 15 minutes." });
}
