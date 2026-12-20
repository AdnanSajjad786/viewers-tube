import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isEligibleStudioUser } from "@/lib/creator-access";
import SocialConnectionsClient from "./social-connections-client";

export const dynamic = "force-dynamic";

export default async function SocialConnectionsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) redirect("/account");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      displayName: true,
      image: true,
      emailVerified: true,
      creatorApplicationStatus: true,
      creatorAgreementAcceptedAt: true,
      creatorSuspendedUntil: true,
      creatorTerminatedAt: true,
    },
  });

  if (!user || !isEligibleStudioUser(user)) redirect("/account");

  return (
    <SocialConnectionsClient
      displayName={user.displayName || "Creator"}
      isAdmin={user.role === "ADMIN"}
    />
  );
}
