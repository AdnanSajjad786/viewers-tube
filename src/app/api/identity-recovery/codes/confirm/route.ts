import { isSameOriginRequest } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  accountTypeAllowed, auditRecovery, hashHighEntropy, normalizeAccountType,
} from "@/lib/identity-recovery";
import { prisma } from "@/lib/prisma";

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


  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in to activate recovery codes." }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const type = normalizeAccountType(body.accountType);
  const token = typeof body.confirmationToken === "string" ? body.confirmationToken : "";
  if (!type || token.length < 20 || token.length > 200) {
    return NextResponse.json({ error: "Invalid recovery-code confirmation." }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true, signupType: true, creatorApplicationStatus: true },
  });
  if (!user || !accountTypeAllowed(user, type)) {
    return NextResponse.json({ error: "You are not authorized to activate these codes." }, { status: 403 });
  }

  const tokenHash = hashHighEntropy(token);
  try {
    await prisma.$transaction(async (tx) => {
      const pending = await tx.identityRecoveryCode.findMany({
        where: {
          userId: user.id, accountType: type, generationTokenHash: tokenHash,
          activatedAt: null, usedAt: null, expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (pending.length !== 10) throw new Error("PENDING_BATCH_NOT_FOUND");

      const ids = pending.map((item) => item.id);
      const activated = await tx.identityRecoveryCode.updateMany({
        where: {
          id: { in: ids }, userId: user.id, accountType: type,
          generationTokenHash: tokenHash, activatedAt: null, usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { activatedAt: new Date(), generationTokenHash: null },
      });
      if (activated.count !== 10) throw new Error("PENDING_BATCH_CHANGED");

      await tx.identityRecoveryCode.updateMany({
        where: {
          userId: user.id, accountType: type, id: { notIn: ids },
          activatedAt: { not: null }, usedAt: null,
        },
        data: { usedAt: new Date() },
      });

      await tx.identityRecoveryAudit.create({
        data: { userId: user.id, accountType: type, action: "RECOVERY_CODES_ACTIVATED" },
      });
    });
  } catch {
    return NextResponse.json({
      error: "These pending codes could not be activated. Your previous active codes have not been replaced.",
    }, { status: 409 });
  }

  await auditRecovery(request, {
    userId: user.id, accountType: type, action: "RECOVERY_CODES_ACTIVATED_CONFIRMED",
  });
  return NextResponse.json({ ok: true, message: "Your new recovery codes are active. Previous unused codes have been invalidated." });
}
