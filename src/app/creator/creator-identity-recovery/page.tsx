import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { IdentityRecoveryClient } from "@/app/identity-recovery-client";

export default async function CreatorIdentityRecoveryPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session?.user?.id) {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, signupType: true, creatorApplicationStatus: true },
    });
    const creatorAccount = user?.role === "CREATOR" ||
      (user?.signupType === "CREATOR" && user.creatorApplicationStatus === "PENDING");
    if (!creatorAccount) redirect("/account");
  }
  return <IdentityRecoveryClient accountType="CREATOR" />;
}
