import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };
type ElementType = "CARD" | "END_SCREEN_VIDEO" | "END_SCREEN_LINK";
type ElementInput = {
  type: ElementType;
  title: string;
  targetVideoId: string | null;
  targetUrl: string | null;
  startMs: number;
  durationMs: number;
};

async function authorize(videoId: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    return { response: NextResponse.json({ error: "Sign in required." }, { status: 401 }) };
  }
  if (!(await isEligibleStudioUserById(session.user.id))) {
    return { response: NextResponse.json({ error: "Creator account is not eligible." }, { status: 403 }) };
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, role: true },
  });
  if (!user || !["ADMIN", "CREATOR"].includes(user.role)) {
    return { response: NextResponse.json({ error: "Admin or Creator access required." }, { status: 403 }) };
  }
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    select: {
      id: true,
      durationMs: true,
      channel: { select: { owner: { select: { id: true } } } },
    },
  });
  if (!video) {
    return { response: NextResponse.json({ error: "Video not found." }, { status: 404 }) };
  }
  if (user.role !== "ADMIN" && video.channel.owner.id !== user.id) {
    return { response: NextResponse.json({ error: "You can edit elements only on your own videos." }, { status: 403 }) };
  }
  return { user, video };
}

function validateElement(raw: unknown): ElementInput | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const type = item.type;
  const title = typeof item.title === "string" ? item.title.trim() : "";
  const targetVideoId = typeof item.targetVideoId === "string" && item.targetVideoId.trim()
    ? item.targetVideoId.trim() : null;
  const targetUrl = typeof item.targetUrl === "string" && item.targetUrl.trim()
    ? item.targetUrl.trim() : null;
  const startMs = item.startMs;
  const durationMs = item.durationMs;
  if (
    !["CARD", "END_SCREEN_VIDEO", "END_SCREEN_LINK"].includes(String(type)) ||
    !title || title.length > 100 ||
    typeof startMs !== "number" || !Number.isSafeInteger(startMs) || startMs < 0 || startMs > 86_400_000 ||
    typeof durationMs !== "number" || !Number.isSafeInteger(durationMs) || durationMs < 1_000 || durationMs > 60_000
  ) return null;

  if (type === "END_SCREEN_VIDEO" && !targetVideoId) return null;
  if (type === "END_SCREEN_LINK" && !targetUrl) return null;
  if (type === "CARD" && !targetVideoId && !targetUrl) return null;
  if (targetVideoId && targetUrl) return null;
  if (targetUrl) {
    try {
      const url = new URL(targetUrl);
      if (url.protocol !== "https:" || url.username || url.password) return null;
    } catch { return null; }
  }

  return {
    type: type as ElementType,
    title,
    targetVideoId,
    targetUrl,
    startMs,
    durationMs,
  };
}

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await authorize(id);
    if ("response" in access) return access.response;

    const elements = await prisma.$queryRaw<Array<{
      id: string; type: string; title: string; targetVideoId: string | null;
      targetUrl: string | null; startMs: number; durationMs: number; position: number;
    }>>`
      SELECT "id", "type", "title", "targetVideoId", "targetUrl",
             "startMs", "durationMs", "position"
      FROM "VideoElement"
      WHERE "videoId" = ${id}
      ORDER BY "position" ASC
    `;
    return NextResponse.json({ elements }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Studio video elements lookup failed:", error);
    return NextResponse.json({ error: "Could not load video cards and end screens." }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const access = await authorize(id);
    if ("response" in access) return access.response;

    const body = await request.json() as { elements?: unknown };
    if (!Array.isArray(body.elements) || body.elements.length > 20) {
      return NextResponse.json({ error: "Provide a list of up to 20 video elements." }, { status: 400 });
    }
    const elements = body.elements.map(validateElement);
    if (elements.some(item => item === null)) {
      return NextResponse.json({
        error: "Check each card or end screen: title, type, HTTPS link or target video, start time and duration.",
      }, { status: 400 });
    }
    const clean = elements as ElementInput[];

    if (
      access.video.durationMs !== null &&
      clean.some(item => item.startMs + item.durationMs > access.video.durationMs!)
    ) {
      return NextResponse.json({
        error: "Each card or end screen must finish within the source video's verified duration.",
      }, { status: 400 });
    }

    const targetIds = [...new Set(clean.map(item => item.targetVideoId).filter((value): value is string => !!value))];
    if (targetIds.length) {
      const targets = await prisma.video.findMany({
        where: {
          id: { in: targetIds },
          status: "READY",
          removedAt: null,
          visibility: { in: ["PUBLIC", "UNLISTED"] },
          OR: [{ scheduledAt: null }, { scheduledAt: { lte: new Date() } }],
          channel: { owner: { creatorTerminatedAt: null } },
        },
        select: { id: true },
      });
      if (targets.length !== targetIds.length) {
        return NextResponse.json({ error: "Every target video must be ready and publicly viewable." }, { status: 400 });
      }
    }

    await prisma.$transaction(async tx => {
      await tx.$executeRaw`DELETE FROM "VideoElement" WHERE "videoId" = ${id}`;
      for (let position = 0; position < clean.length; position++) {
        const item = clean[position];
        await tx.$executeRaw`
          INSERT INTO "VideoElement"
            ("id", "videoId", "type", "title", "targetVideoId", "targetUrl",
             "startMs", "durationMs", "position", "createdAt", "updatedAt")
          VALUES
            (${randomUUID()}, ${id}, ${item.type}, ${item.title}, ${item.targetVideoId},
             ${item.targetUrl}, ${item.startMs}, ${item.durationMs}, ${position},
             NOW(), NOW())
        `;
      }
    });

    return NextResponse.json({ success: true, count: clean.length });
  } catch (error) {
    console.error("Studio video elements save failed:", error);
    return NextResponse.json({ error: "Could not save video cards and end screens." }, { status: 500 });
  }
}
