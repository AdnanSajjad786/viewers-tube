import { createHash, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type IdentityAccountType = "ADMIN" | "CREATOR";

type IdentityUser = {
  id: string;
  email: string;
  role: string;
  signupType: string;
  creatorApplicationStatus: string;
  creatorSuspendedUntil: Date | null;
  creatorTerminatedAt: Date | null;
};

export function getIdentityAccountType(
  user: IdentityUser,
): IdentityAccountType | null {
  if (user.role === "ADMIN") return "ADMIN";

  if (
    user.role === "CREATOR" &&
    !user.creatorTerminatedAt &&
    (!user.creatorSuspendedUntil ||
      user.creatorSuspendedUntil <= new Date())
  ) {
    return "CREATOR";
  }

  if (
    user.role === "VIEWER" &&
    user.signupType === "CREATOR" &&
    user.creatorApplicationStatus === "PENDING"
  ) {
    return "CREATOR";
  }

  return null;
}

export function requestHasSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function getIdentityUpdateUser(
  request: NextRequest,
) {
  const session = await auth.api.getSession({
    headers: request.headers,
  });

  if (!session?.user?.id) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      email: true,
      role: true,
      signupType: true,
      creatorApplicationStatus: true,
      creatorSuspendedUntil: true,
      creatorTerminatedAt: true,
    },
  });

  if (!user || !getIdentityAccountType(user)) return null;

  return {
    user,
    accountType: getIdentityAccountType(user)!,
  };
}

export async function consumeIdentityUpdateLimit(
  request: NextRequest,
  userId: string,
  scope: string,
  maximum = 5,
): Promise<boolean> {
  const ip =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";

  const keyHash = createHash("sha256")
    .update(`identity-update:${scope}:${userId}:${ip}`)
    .digest("hex");

  const now = new Date();
  const cutoff = new Date(now.getTime() - 15 * 60 * 1000);

  const rows = await prisma.$queryRaw<Array<{ attempts: number }>>`

      INSERT INTO "IdentityRecoveryAttempt"
        ("id", "keyHash", "attempts", "windowStartedAt", "updatedAt")
      VALUES
        (${randomUUID()}, ${keyHash}, 1, ${now}, ${now})
      ON CONFLICT ("keyHash") DO UPDATE SET
        "attempts" = CASE
          WHEN "IdentityRecoveryAttempt"."windowStartedAt" <= ${cutoff}
          THEN 1
          ELSE "IdentityRecoveryAttempt"."attempts" + 1
        END,
        "windowStartedAt" = CASE
          WHEN "IdentityRecoveryAttempt"."windowStartedAt" <= ${cutoff}
          THEN ${now}
          ELSE "IdentityRecoveryAttempt"."windowStartedAt"
        END,
        "updatedAt" = ${now}
      RETURNING "attempts"
  `;

  return Boolean(rows[0] && rows[0].attempts <= maximum);
}
