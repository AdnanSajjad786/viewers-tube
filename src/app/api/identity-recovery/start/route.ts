import { isSameOriginRequest } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  accountTypeAllowed, auditRecovery, consumeRateLimit, getRequestMetadata,
  hashHighEntropy, newRecoveryToken, normalizeAccountType, recoveryCookieName,
} from "@/lib/identity-recovery";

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
  const type = normalizeAccountType(body.accountType);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body.code === "string" ? body.code.replace(/[^a-f0-9]/gi, "").toLowerCase() : "";
  if (!type || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[a-f0-9]{32}$/i.test(code)) {
    return NextResponse.json({ error: "Enter the account email and a valid recovery code." }, { status: 400 });
  }
  if (!(await consumeRateLimit(request, email, type))) {
    await auditRecovery(request, { accountType: type, action: "RECOVERY_RATE_LIMITED" });
    return NextResponse.json({ error: "Too many attempts. Wait 15 minutes before trying again." }, { status: 429 });
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true, signupType: true, creatorApplicationStatus: true },
  });
  if (!user || !accountTypeAllowed(user, type)) {
    await auditRecovery(request, { accountType: type, action: "RECOVERY_REJECTED" });
    return NextResponse.json({ error: "The account details or recovery code could not be verified." }, { status: 401 });
  }

  const codeHash = hashHighEntropy(code);
  const recoveryCode = await prisma.identityRecoveryCode.findFirst({
    where: { userId: user.id, accountType: type, codeHash, activatedAt: { not: null }, usedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  if (!recoveryCode) {
    await auditRecovery(request, { userId: user.id, accountType: type, action: "RECOVERY_REJECTED" });
    return NextResponse.json({ error: "The account details or recovery code could not be verified." }, { status: 401 });
  }

  const rawToken = newRecoveryToken();
  const metadata = getRequestMetadata(request);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  try {
    await prisma.$transaction(async (tx) => {
      const consumed = await tx.identityRecoveryCode.updateMany({
        where: { id: recoveryCode.id, activatedAt: { not: null }, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) throw new Error("RECOVERY_CODE_ALREADY_USED");
      await tx.identityRecoverySession.create({
        data: {
          userId: user.id,
          accountType: type,
          tokenHash: hashHighEntropy(rawToken),
          expiresAt,
          ipAddress: metadata.ipAddress,
          userAgent: metadata.userAgent,
        },
      });
      await tx.identityRecoveryAudit.create({
        data: { userId: user.id, accountType: type, action: "RECOVERY_SESSION_CREATED", ipAddress: metadata.ipAddress, userAgent: metadata.userAgent },
      });
    });
  } catch {
    return NextResponse.json({ error: "This recovery code has already been used. Try another unused code." }, { status: 409 });
  }

  const response = NextResponse.json({ ok: true, message: "Recovery identity verified. This restricted session expires in 15 minutes." });
  response.cookies.set(recoveryCookieName(type), rawToken, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict",
    path: "/", maxAge: 15 * 60,
  });
  return response;
}
