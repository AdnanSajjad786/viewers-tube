import { isSameOriginRequest } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { consumeIdentityUpdateLimit, getIdentityUpdateUser } from "@/lib/identity-update";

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

    if (!(await consumeIdentityUpdateLimit(request, identity.user.id, "password-change"))) {
      return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
    }

    const body = await request.json();
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    const confirmPassword = String(body.confirmPassword || "");

    if (!currentPassword || newPassword.length < 8 || newPassword.length > 128) {
      return NextResponse.json({ error: "Enter your current password and a new password of 8–128 characters." }, { status: 400 });
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: "The new passwords do not match." }, { status: 400 });
    }

    if (newPassword === currentPassword) {
      return NextResponse.json({ error: "Choose a password different from your current password." }, { status: 400 });
    }

    const credential = await prisma.account.findFirst({
      where: { userId: identity.user.id, providerId: "credential" },
      select: { id: true },
    });

    if (!credential) {
      return NextResponse.json({ error: "Password changes are unavailable for accounts using an external sign-in provider." }, { status: 400 });
    }

    const result = await auth.api.changePassword({
      body: {
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      },
      headers: request.headers,
      asResponse: true,
    });

    if (!result.ok) {
      return NextResponse.json({ error: "Password change failed. Check your current password and try again." }, { status: result.status || 400 });
    }

    try {
      await prisma.identityRecoveryAudit.create({
        data: {
          userId: identity.user.id,
          accountType: identity.accountType,
          action: "IDENTITY_PASSWORD_CHANGED",
          ipAddress:
            request.headers.get("cf-connecting-ip") ||
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            null,
          userAgent: request.headers.get("user-agent")?.slice(0, 500) || null,
        },
      });
    } catch {
      // Do not report failure after Better Auth has already changed the password.
    }

    const response = NextResponse.json({
      ok: true,
      message: "Your password has been changed successfully.",
    });

    for (const cookie of result.headers.getSetCookie()) {
      response.headers.append("set-cookie", cookie);
    }

    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return NextResponse.json({ error: "Unable to change your password. Check your current password and try again." }, { status: 400 });
  }
}
