import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const GATES = [
  ["preflight", "Preflight and environment verification"],
  ["recovery", "Create verified recovery snapshot"],
  ["git-review", "Inspect local Git and GitHub state"],
  ["implementation", "Feature planning and implementation"],
  ["local-verification", "Local application verification"],
  ["eslint", "ESLint verification"],
  ["typescript", "TypeScript verification"],
  ["tests", "Tests and integration verification"],
  ["prisma-review", "Prisma schema and migration review"],
  ["database-backup", "Production database backup"],
  ["database-migration", "Approved production database migration"],
  ["production-build", "Production build verification"],
  ["final-git-review", "Final Git change review"],
  ["git-commit", "Explicit staging and commit approval"],
  ["github-push", "Approved GitHub push and remote verification"],
  ["cloudflare-preview", "Cloudflare Preview build and deployment"],
  ["preview-test", "Preview testing and cleanup"],
  ["production-deploy", "Production deployment and health verification"],
] as const;

const APPROVAL_GATES = new Set([11, 14, 15, 16, 18]);

async function requireAdmin(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true },
  });
  return user?.role === "ADMIN" ? session.user.id : null;
}

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: NextRequest) {
  try {
    if (!(await requireAdmin(request))) return fail("Administrator access required.", 403);

    const releases = await prisma.engineeringRelease.findMany({
      orderBy: { startedAt: "desc" },
      take: 30,
      include: {
        gates: {
          orderBy: { gateNumber: "asc" },
          include: { attempts: { orderBy: { attempt: "desc" }, take: 5 } },
        },
      },
    });

    return NextResponse.json(
      { releases, gates: GATES.map((gate, index) => ({ gateNumber: index + 1, gateKey: gate[0], title: gate[1] })), checkedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Engineering release read failed:", error);
    return fail("Release history is unavailable. The additive database migration may not yet be applied.", 503);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actorId = await requireAdmin(request);
    if (!actorId) return fail("Administrator access required.", 403);

    const body = await request.json() as {
      action?: string;
      releaseId?: string;
      gateId?: string;
      evidence?: string;
      approvalConfirmed?: boolean;
      status?: string;
      releaseIds?: string[];
    };

    if (body.action === "create") {
      const active = await prisma.engineeringRelease.findFirst({
        where: { status: "RUNNING" },
        select: { id: true },
      });
      if (active) return fail("An active release already exists. Finish or fail it before creating another.", 409);

      const release = await prisma.engineeringRelease.create({
        data: {
          status: "RUNNING",
          gates: {
            create: GATES.map(([gateKey, title], index) => ({
              gateNumber: index + 1,
              gateKey,
              title,
              status: "PENDING",
            })),
          },
        },
        include: { gates: { orderBy: { gateNumber: "asc" } } },
      });
      return NextResponse.json({ release });
    }

    if (body.action === "clear-history") {
      if (body.approvalConfirmed !== true) return fail("Explicit archive deletion confirmation is required.", 403);
      const ids = Array.isArray(body.releaseIds) ? [...new Set(body.releaseIds.filter((id) => typeof id === "string" && id.length > 0))] : [];
      if (!ids.length || ids.length > 20) return fail("Select between 1 and 20 older completed releases.");

      const completed = await prisma.engineeringRelease.findMany({
        where: { status: "COMPLETED" },
        orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }],
        select: { id: true },
      });
      const protectedIds = new Set(completed.slice(0, 10).map((item) => item.id));
      if (ids.some((id) => protectedIds.has(id))) return fail("The latest 10 completed releases are protected.", 403);

      const eligibleIds = new Set(completed.slice(10).map((item) => item.id));
      if (ids.some((id) => !eligibleIds.has(id))) return fail("Only older completed releases can be deleted.", 403);

      const result = await prisma.engineeringRelease.deleteMany({
        where: { id: { in: ids }, status: "COMPLETED" },
      });
      if (result.count !== ids.length) return fail("Archive changed during deletion. Refresh and review again.", 409);
      return NextResponse.json({ ok: true, deleted: result.count });
    }

    if (body.action === "close-failed") {
      if (!body.releaseId) return fail("Release identifier is required.");
      const target = await prisma.engineeringRelease.findUnique({
        where: { id: body.releaseId },
        include: { gates: { select: { status: true } } },
      });
      if (!target || target.status !== "RUNNING") return fail("Active release not found.", 404);
      if (target.gates.some((gate) => gate.status === "RUNNING")) return fail("A running gate must be resolved before closing this release.", 409);
      if (!target.gates.some((gate) => gate.status === "FAILED")) return fail("A release can only be closed after a gate has failed.", 409);
      await prisma.engineeringRelease.update({
        where: { id: target.id },
        data: { status: "FAILED", completedAt: new Date(), summary: "Closed by administrator after failed gate; gate evidence and attempt history retained." },
      });
      return NextResponse.json({ ok: true, status: "FAILED" });
    }

    if (!body.releaseId || !body.gateId) return fail("Release and gate identifiers are required.");

    const release = await prisma.engineeringRelease.findUnique({
      where: { id: body.releaseId },
      include: { gates: { orderBy: { gateNumber: "asc" } } },
    });
    if (!release || release.status !== "RUNNING") return fail("Active release not found.", 404);

    const gate = release.gates.find((item) => item.id === body.gateId);
    if (!gate) return fail("Gate not found.", 404);

    if (body.action === "start") {
      if (gate.status === "SUCCESS") return fail("A verified gate cannot be restarted.");
      const previous = release.gates.find((item) => item.gateNumber === gate.gateNumber - 1);
      if (previous && previous.status !== "SUCCESS") {
        return fail("Complete the previous gate successfully before starting this gate.", 409);
      }
      if (gate.status === "RUNNING") return fail("This gate already has a running attempt.", 409);

      const nextAttempt = gate.attemptCount + 1;
      await prisma.engineeringReleaseGate.update({
        where: { id: gate.id },
        data: { status: "RUNNING", startedAt: new Date(), completedAt: null, error: null, attemptCount: nextAttempt },
      });
      await prisma.engineeringGateAttempt.create({
        data: { gateId: gate.id, attempt: nextAttempt, status: "RUNNING" },
      });
      return NextResponse.json({ ok: true, message: `Gate ${gate.gateNumber} attempt ${nextAttempt} started.` });
    }

    if (body.action === "complete" || body.action === "fail") {
      if (gate.status !== "RUNNING") return fail("Only a running gate attempt can be completed or failed.", 409);
      const evidence = (body.evidence || "").trim();
      if (evidence.length < 8) return fail("Provide at least 8 characters of verification evidence.");
      if (body.action === "complete" && APPROVAL_GATES.has(gate.gateNumber) && body.approvalConfirmed !== true) {
        return fail("This gate requires explicit approval confirmation.", 403);
      }

      const status = body.action === "complete" ? "SUCCESS" : "FAILED";
      const completedAt = new Date();
      await prisma.engineeringGateAttempt.update({
        where: { gateId_attempt: { gateId: gate.id, attempt: gate.attemptCount } },
        data: { status, completedAt, output: evidence },
      });
      await prisma.engineeringReleaseGate.update({
        where: { id: gate.id },
        data: { status, completedAt, output: evidence, error: status === "FAILED" ? evidence : null },
      });

      if (status === "SUCCESS" && gate.gateNumber === GATES.length) {
        await prisma.engineeringRelease.update({
          where: { id: release.id },
          data: { status: "COMPLETED", completedAt },
        });
      }
      return NextResponse.json({ ok: true, status });
    }

    return fail("Unknown release action.");
  } catch (error) {
    console.error("Engineering release action failed:", error);
    return fail("Release action failed. Check migration state and server logs.", 500);
  }
}
