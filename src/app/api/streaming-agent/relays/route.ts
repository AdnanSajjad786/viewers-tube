import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authenticateStreamingAgent } from "@/lib/streaming-agent-auth";

const LEASE_MS = 45_000;
const VALID_STATUSES = ["RUNNING", "FAILED", "IDLE"] as const;

export async function POST(request: Request) {
  const agent = await authenticateStreamingAgent(request);

  if (!agent) {
    return NextResponse.json(
      { error: "Invalid or revoked agent credentials." },
      { status: 401 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const action = input.action;
  const now = new Date();

  if (action === "claim" || action === "renew") {
    const candidates = await prisma.liveRelay.findMany({
      where: {
        enabled: true,
        liveStream: {
          is: {
            enabled: true,
            visibility: "PUBLIC",
            channel: {
              is: {
                owner: { is: { id: agent.userId } },
              },
            },
          },
        },
        OR: [
          { agentId: agent.id },
          { agentId: null },
          { leaseExpiresAt: { lte: now } },
        ],
      },
      select: { id: true },
      take: 50,
    });

    const expiresAt = new Date(now.getTime() + LEASE_MS);
    const claimedIds: string[] = [];

    for (const candidate of candidates) {
      const result = await prisma.liveRelay.updateMany({
        where: {
          id: candidate.id,
          enabled: true,
          liveStream: {
            is: {
              enabled: true,
              visibility: "PUBLIC",
              channel: {
                is: {
                  owner: { is: { id: agent.userId } },
                },
              },
            },
          },
          OR: [
            { agentId: agent.id },
            { agentId: null },
            { leaseExpiresAt: { lte: now } },
          ],
        },
        data: {
          agentId: agent.id,
          leaseExpiresAt: expiresAt,
        },
      });

      if (result.count === 1) claimedIds.push(candidate.id);
    }

    const relays = await prisma.liveRelay.findMany({
      where: {
        id: { in: claimedIds },
        agentId: agent.id,
        enabled: true,
      },
      select: {
        id: true,
        liveStreamId: true,
        destination: true,
        status: true,
        attempts: true,
        leaseExpiresAt: true,
        liveStream: {
          select: {
            streamPath: true,
            title: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      agentId: agent.id,
      leaseSeconds: Math.floor(LEASE_MS / 1000),
      serverTime: now.toISOString(),
      relays,
    });
  }

  if (action === "status") {
    const id = typeof input.relayId === "string" ? input.relayId : "";
    const status = input.status;

    if (!id || !VALID_STATUSES.includes(status as typeof VALID_STATUSES[number])) {
      return NextResponse.json(
        { error: "A valid relay ID and status are required." },
        { status: 400 },
      );
    }

    const lastError = typeof input.error === "string"
      ? input.error.replace(/[\r\n]/g, " ").slice(0, 300)
      : null;

    const result = await prisma.liveRelay.updateMany({
      where: {
        id,
        agentId: agent.id,
        enabled: true,
        leaseExpiresAt: { gt: now },
      },
      data: {
        status: status as typeof VALID_STATUSES[number],
        lastError: status === "FAILED" ? (lastError || "AGENT_RELAY_FAILED") : null,
        ...(status === "RUNNING"
          ? { startedAt: now, lastStartedAt: now }
          : status === "FAILED"
            ? { stoppedAt: now }
            : {}),
      },
    });

    if (!result.count) {
      return NextResponse.json(
        { error: "Relay lease expired, revoked or not owned by this agent." },
        { status: 409 },
      );
    }

    return NextResponse.json({ success: true, relayId: id, status });
  }

  if (action === "release") {
    const id = typeof input.relayId === "string" ? input.relayId : "";

    if (!id) {
      return NextResponse.json({ error: "A relay ID is required." }, { status: 400 });
    }

    const result = await prisma.liveRelay.updateMany({
      where: { id, agentId: agent.id },
      data: {
        agentId: null,
        leaseExpiresAt: null,
        status: "IDLE",
        stoppedAt: now,
      },
    });

    return NextResponse.json({
      success: true,
      released: result.count === 1,
    });
  }

  return NextResponse.json(
    { error: "Supported actions are claim, renew, status and release." },
    { status: 400 },
  );
}
