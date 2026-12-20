import WebsiteAuditPanel from "./website-audit-panel";
import Link from "next/link";
import GitManagerPanel from "./git-manager-panel";
import PreviewControlPanel from "./preview-control-panel";
import ReleaseMonitorPanel from "./release-monitor-panel";
import ConfigurationRecoveryPanel from "./configuration-recovery-panel";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";


const tools = [
  {
    name: "AI Engineering Agent",
    description: "Use the existing AI workspace for diagnostics, code analysis and controlled engineering tasks.",
    href: "/ai-command-centre",
    action: "Open AI Command Centre",
    color: "violet",
  },
  {
    name: "Local Diagnostics",
    description: "Open the existing Repair Centre for application and service diagnostics.",
    href: "/repair-centre",
    action: "Open Repair Centre",
    color: "amber",
  },
];

export default async function EngineeringControlCentrePage() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user?.id) redirect("/login");

  const administrator = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true },
  });

  if (administrator?.role !== "ADMIN") redirect("/account");

  return (
    <main className="min-h-screen bg-[#080b13] px-5 py-10 text-white">
      <div className="mx-auto max-w-7xl">
        <Link href="/admin" className="text-sm text-cyan-300 hover:text-cyan-200">
          ← Admin Dashboard
        </Link>

        <header className="mt-8 rounded-3xl border border-cyan-300/20 bg-[radial-gradient(ellipse_at_10%_0%,#155e7533,transparent_50%),#0c1322] p-6 sm:p-9">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-emerald-300">
            Protected administrator workspace
          </p>
          <h1 className="mt-3 text-3xl font-black sm:text-5xl">
            Engineering Control Centre
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">
            Manage engineering diagnostics, code review, configuration recovery
            and release verification for VIEWERS TUBE.
          </p>
          <div className="mt-5 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-2 text-emerald-200">
              Administrator access verified
            </span>
            <span className="rounded-full border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 text-cyan-200">
              Live release status · see Release Monitor
            </span>
          </div>
        </header>

        <section className="mt-8">
          <h2 className="text-xl font-bold">Engineering tools</h2>
          <p className="mt-1 text-sm text-slate-400">
            Open the existing engineering and diagnostic workspaces.
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {tools.map((tool) => (
              <article key={tool.name} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                <h3 className="text-lg font-bold">{tool.name}</h3>
                <p className="mt-2 min-h-12 text-sm leading-6 text-slate-400">
                  {tool.description}
                </p>
                {tool.href.startsWith("/") ? (
                  <Link href={tool.href} className="mt-4 inline-flex rounded-lg border border-cyan-300/30 px-4 py-2 text-sm font-semibold text-cyan-200 hover:bg-cyan-300/10">
                    {tool.action} →
                  </Link>
                ) : (
                  <span className="mt-4 inline-flex rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-400">
                    {tool.action}
                  </span>
                )}
              </article>
            ))}
          </div>
        </section>

        <div className="mt-8">
          <WebsiteAuditPanel />
        </div>

        <div className="mt-8">
          <GitManagerPanel />
        </div>

        <section className="mt-8" id="cloudflare-preview">
          <PreviewControlPanel />
        </section>


        <section className="mt-10" id="release-monitor">
          <ReleaseMonitorPanel />
        </section>

        <section id="configuration-recovery" className="mt-8">
          <ConfigurationRecoveryPanel />
        </section>

        <footer className="mt-10 border-t border-white/10 pt-5 text-xs text-slate-500">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-slate-300">
                VIEWERS TUBE Engineering Control Centre · Protected Administrator Area
              </p>
              <p className="mt-2 text-slate-400">
                Designed, developed, and implemented by{" "}
                <span className="font-semibold text-cyan-300">Adnan Sajjad</span>.
              </p>
            </div>
            <a
              href="https://linktr.ee/adnansajjad786"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-2 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.06] px-3 py-2 font-semibold text-cyan-300 transition hover:border-cyan-300/50 hover:bg-cyan-300/10 hover:text-cyan-200"
            >
              <span aria-hidden="true">↗</span>
              Connect on Linktree
            </a>
          </div>
        </footer>
      </div>
    </main>
  );
}
