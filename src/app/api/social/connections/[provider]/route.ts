import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ provider: string }> };

export async function DELETE(_request: Request, context: Context) {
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

    const { provider: connectionId } = await context.params;
    if (!connectionId || connectionId.length > 128) {
      return NextResponse.json({ error: "Invalid connection ID." }, { status: 400 });
    }
    const deleted = await prisma.creatorSocialConnection.deleteMany({
      where: { id: connectionId, userId },
    });
    if (deleted.count !== 1) return NextResponse.json({ error: "Connection not found." }, { status: 404 });
    return NextResponse.json({ success: true, disconnected: true });
  } catch {
    return NextResponse.json({ error: "Unable to disconnect social account." }, { status: 500 });
  }
}
