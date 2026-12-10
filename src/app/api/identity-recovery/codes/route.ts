import { isSameOriginRequest } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createRecoveryCodes, accountTypeAllowed, normalizeAccountType, auditRecovery } from "@/lib/identity-recovery";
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


  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Sign in to generate recovery codes." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const type = normalizeAccountType(body.accountType);
    if (!type) {
      return NextResponse.json({ error: "Invalid recovery account type." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, role: true, signupType: true, creatorApplicationStatus: true },
    });

    if (!user || !accountTypeAllowed(user, type)) {
      return NextResponse.json({ error: "You are not authorized to create these recovery codes." }, { status: 403 });
    }

    const generated = await createRecoveryCodes(user.id, type);
    await auditRecovery(request, {
      userId: user.id,
      accountType: type,
      action: "RECOVERY_CODES_GENERATED_PENDING",
    });

    return NextResponse.json({
      codes: generated.codes,
      confirmationToken: generated.confirmationToken,
      warning: "These codes are pending. Store them securely, then confirm activation. Your previous active codes remain valid until activation.",
    });
  } catch (error) {
    console.error("[identity-recovery] Code generation failed:", error);
    const detail = error instanceof Error ? error.message : String(error);
    return NextResponse.json({
      error: process.env.NODE_ENV === "development"
        ? `Recovery code generation failed: ${detail}`
        : "Recovery code generation failed. Please check the server logs.",
    }, { status: 500 });
  }
}
