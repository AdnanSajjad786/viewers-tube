import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session?.user?.id) {
      return Response.json({
        authenticated: false,
        canViewStudio: false,
        canViewAdmin: false,
      }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        role: true,
        signupType: true,
        creatorApplicationStatus: true,
        creatorSuspendedUntil: true,
        creatorTerminatedAt: true,
      },
    });

    if (!user) {
      return Response.json({
        authenticated: false,
        canViewStudio: false,
        canViewAdmin: false,
      }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    const canViewAdmin = user.role === "ADMIN";

    const suspended =
      user.creatorSuspendedUntil !== null &&
      user.creatorSuspendedUntil !== undefined &&
      user.creatorSuspendedUntil.getTime() > Date.now();

    const terminated = Boolean(user.creatorTerminatedAt);

    const approvedCreator =
      (user.signupType === "CREATOR" ||
        user.role === "CREATOR") &&
      user.creatorApplicationStatus === "APPROVED" &&
      !suspended &&
      !terminated;

    return Response.json({
      authenticated: true,
      canViewStudio: canViewAdmin || approvedCreator,
      canViewAdmin,
    }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Navigation permissions error:", error);

    return Response.json(
      {
        authenticated: false,
        canViewStudio: false,
        canViewAdmin: false,
      },
      {
        status: 500,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  }
}
