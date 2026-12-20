import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    const userId = session?.user?.id;
    if (!userId) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, signupType: true, creatorApplicationStatus: true },
    });
    if (!user || (user.role !== "ADMIN" &&
      !(user.signupType === "CREATOR" && user.creatorApplicationStatus === "APPROVED"))) {
      return NextResponse.json({ error: "Approved Creator or Admin access required." }, { status: 403 });
    }

    const connections = await prisma.creatorSocialConnection.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true, provider: true, providerAccountId: true, displayName: true,
        scopes: true, status: true, accessTokenExpiresAt: true,
        refreshTokenExpiresAt: true, createdAt: true, updatedAt: true,
      },
    });
    return NextResponse.json({ connections });
  } catch {
    return NextResponse.json({ error: "Unable to load social connections." }, { status: 500 });
  }
}
