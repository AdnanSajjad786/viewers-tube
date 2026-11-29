import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export type RecoveryAccountType = "ADMIN" | "CREATOR";
export const recoveryCookieName = (type: RecoveryAccountType) =>
  type === "ADMIN" ? "vt_admin_recovery" : "vt_creator_recovery";

export const hashHighEntropy = (value: string) => createHash("sha256").update(value).digest("hex");
const hashShortCode = (value: string) => {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not configured.");
  return createHmac("sha256", secret).update(value).digest("hex");
};

export function safeEqualHex(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

export function accountTypeAllowed(
  user: { role: string; signupType: string; creatorApplicationStatus: string },
  type: RecoveryAccountType,
): boolean {
  if (type === "ADMIN") return user.role === "ADMIN";
  return user.role === "CREATOR" ||
    (user.signupType === "CREATOR" && user.creatorApplicationStatus === "PENDING");
}

export function normalizeAccountType(value: unknown): RecoveryAccountType | null {
  return value === "ADMIN" || value === "CREATOR" ? value : null;
}

export function getRequestMetadata(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    ipAddress: request.headers.get("cf-connecting-ip") || forwarded || null,
    userAgent: request.headers.get("user-agent")?.slice(0, 500) || null,
  };
}

export async function auditRecovery(
  request: NextRequest,
  input: { userId?: string | null; accountType: RecoveryAccountType; action: string },
) {
  const metadata = getRequestMetadata(request);
  await prisma.identityRecoveryAudit.create({
    data: {
      userId: input.userId || null,
      accountType: input.accountType,
      action: input.action,
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent,
    },
  });
}

export async function consumeRateLimit(request: NextRequest, email: string, type: RecoveryAccountType) {
  const metadata = getRequestMetadata(request);
  const identifier = `${type}:${(metadata.ipAddress || "unknown").slice(0, 100)}:${email.toLowerCase()}`;
  const keyHash = hashHighEntropy(identifier);
  const now = new Date();
  const windowMs = 15 * 60 * 1000;
  const existing = await prisma.identityRecoveryAttempt.findUnique({ where: { keyHash } });
  if (!existing || now.getTime() - existing.windowStartedAt.getTime() >= windowMs) {
    await prisma.identityRecoveryAttempt.upsert({
      where: { keyHash },
      create: { keyHash, attempts: 1, windowStartedAt: now },
      update: { attempts: 1, windowStartedAt: now },
    });
    return true;
  }
  if (existing.attempts >= 5) return false;
  await prisma.identityRecoveryAttempt.update({
    where: { keyHash },
    data: { attempts: { increment: 1 } },
  });
  return true;
}

export async function createRecoveryCodes(userId: string, type: RecoveryAccountType) {
  const now = new Date();
  const codes = Array.from({ length: 10 }, () => {
    const raw = randomBytes(16).toString("hex").toUpperCase();
    return `${raw.slice(0, 8)}-${raw.slice(8, 16)}-${raw.slice(16, 24)}-${raw.slice(24)}`;
  });
  const confirmationToken = newRecoveryToken();
  const generationTokenHash = hashHighEntropy(confirmationToken);

  await prisma.$transaction(async (tx) => {
    // Replace only abandoned pending batches. Existing active codes remain valid.
    await tx.identityRecoveryCode.updateMany({
      where: { userId, accountType: type, activatedAt: null, usedAt: null },
      data: { usedAt: now, generationTokenHash: null },
    });
    await tx.identityRecoveryCode.createMany({
      data: codes.map((code) => ({
        userId,
        accountType: type,
        codeHash: hashHighEntropy(code.replaceAll("-", "").toLowerCase()),
        generationTokenHash,
        expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
      })),
    });
  });

  return { codes, confirmationToken };
}

export async function getRecoverySession(request: NextRequest, type: RecoveryAccountType) {
  const token = request.cookies.get(recoveryCookieName(type))?.value;
  if (!token) return null;
  const session = await prisma.identityRecoverySession.findUnique({
    where: { tokenHash: hashHighEntropy(token) },
    include: { user: { select: { id: true, role: true, signupType: true, creatorApplicationStatus: true } } },
  });
  if (!session || session.accountType !== type || session.usedAt || session.expiresAt <= new Date()) return null;
  if (!accountTypeAllowed(session.user, type)) return null;
  return session;
}

export function newRecoveryToken() {
  return randomBytes(32).toString("base64url");
}

export function hashRecoveryToken(token: string) {
  return hashHighEntropy(token);
}

export function newEmailCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashEmailCode(code: string) {
  return hashShortCode(code);
}
