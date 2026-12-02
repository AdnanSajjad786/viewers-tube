import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";

const TYPES = ["POST", "COLLABORATION", "IDEA"] as const;
type WorkspaceType = typeof TYPES[number];

function validType(value: string): value is WorkspaceType {
  return TYPES.includes(value as WorkspaceType);
}

function validStatus(type: WorkspaceType, status: unknown): status is string {
  const allowed: Record<WorkspaceType, string[]> = {
    POST: ["DRAFT", "PUBLISHED", "ARCHIVED"],
    COLLABORATION: ["DRAFT", "REQUESTED", "ACCEPTED", "DECLINED", "COMPLETED"],
    IDEA: ["IDEA", "IN_PROGRESS", "USED", "ARCHIVED"],
  };
  return typeof status === "string" && allowed[type].includes(status);
}

async function studioUser() {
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
  return { user };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ type: string }> },
) {
  try {
    const { type: rawType } = await context.params;
    if (!validType(rawType)) {
      return NextResponse.json({ error: "Unknown workspace." }, { status: 404 });
    }
    const access = await studioUser();
    if ("response" in access) return access.response;

    const items = await prisma.studioWorkspaceItem.findMany({
      where: {
        type: rawType,
        ...(access.user.role === "ADMIN" ? {} : { ownerId: access.user.id }),
      },
      orderBy: { updatedAt: "desc" },
      take: 300,
    });
    return NextResponse.json({ items }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Studio workspace listing failed:", error);
    return NextResponse.json({ error: "Could not load workspace." }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ type: string }> },
) {
  try {
    const { type: rawType } = await context.params;
    if (!validType(rawType)) {
      return NextResponse.json({ error: "Unknown workspace." }, { status: 404 });
    }
    const access = await studioUser();
    if ("response" in access) return access.response;

    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const title = typeof payload.title === "string" ? payload.title.trim() : "";
    const body = typeof payload.body === "string" ? payload.body : "";
    const status = payload.status ?? (rawType === "IDEA" ? "IDEA" : "DRAFT");
    const tags = Array.isArray(payload.tags)
      ? payload.tags.filter((tag: unknown): tag is string => typeof tag === "string")
          .map((tag: string) => tag.trim()).filter(Boolean)
      : [];
    const visibility = rawType === "POST" ? (payload.visibility ?? "PRIVATE") : "PRIVATE";
    const partnerName = typeof payload.partnerName === "string" ? payload.partnerName.trim() : null;
    const partnerEmail = typeof payload.partnerEmail === "string" ? payload.partnerEmail.trim().toLowerCase() : null;

    if (!title || title.length > 180 || body.length > 20000 ||
        tags.length > 30 || tags.some((tag: string) => tag.length > 50) ||
        !validStatus(rawType, status) ||
        (rawType === "POST" && !["PUBLIC", "PRIVATE"].includes(visibility)) ||
        (partnerName && partnerName.length > 120) ||
        (partnerEmail && (partnerEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(partnerEmail)))) {
      return NextResponse.json({ error: "Check the title, description, tags, status and partner details." }, { status: 400 });
    }
    if (rawType !== "COLLABORATION" && (partnerName || partnerEmail)) {
      return NextResponse.json({ error: "Partner details are only available for collaborations." }, { status: 400 });
    }

    const item = await prisma.studioWorkspaceItem.create({
      data: {
        ownerId: access.user.id,
        type: rawType,
        title,
        body,
        tags,
        status,
        visibility,
        publishedAt: rawType === "POST" && status === "PUBLISHED" && visibility === "PUBLIC" ? new Date() : null,
        partnerName,
        partnerEmail,
      },
    });
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    console.error("Studio workspace creation failed:", error);
    return NextResponse.json({ error: "Could not create workspace item." }, { status: 500 });
  }
}
