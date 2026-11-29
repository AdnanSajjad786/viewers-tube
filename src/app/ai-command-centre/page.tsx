import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AICommandCentreClient } from "./ai-command-centre-client";

export const dynamic = "force-dynamic";
export default async function AICommandCentrePage() {
  const h=await headers();
  const session=await auth.api.getSession({headers:h});
  if(!session?.user?.id) redirect("/login");
  const user=await prisma.user.findUnique({where:{id:session.user.id},select:{role:true}});
  if(user?.role!=="ADMIN") redirect("/account");
  return <AICommandCentreClient />;
}
