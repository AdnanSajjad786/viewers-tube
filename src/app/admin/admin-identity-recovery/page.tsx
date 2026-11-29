import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { IdentityRecoveryClient } from "@/app/identity-recovery-client";
import { IdentityUpdatePanel } from "@/app/identity-update-panel";

export default async function AdminIdentityRecoveryPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  let adminEmail: string | null = null;

  if (session?.user?.id) {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, email: true },
    });

    if (user?.role !== "ADMIN") redirect("/account");
    adminEmail = user.email;
  }

  return (
    <>
      {adminEmail && (
        <IdentityUpdatePanel accountType="ADMIN" currentEmail={adminEmail} />
      )}
      <IdentityRecoveryClient accountType="ADMIN" />
    </>
  );
}
