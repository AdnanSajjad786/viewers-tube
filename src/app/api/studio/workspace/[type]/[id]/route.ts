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
  context: { params: Promise<{ type: string; id: string }> },
) {
  try {
    const { type: rawType, id } = await context.params;

    if (!validType(rawType)) {
      return NextResponse.json(
        { error: "Unknown workspace." },
        { status: 404 },
      );
    }

    const access = await studioUser();
    if ("response" in access) return access.response;

    const item = await prisma.studioWorkspaceItem.findUnique({
      where: { id },
    });

    if (!item || item.type !== rawType) {
      return NextResponse.json(
        { error: "Workspace item not found." },
        { status: 404 },
      );
    }

    if (
      access.user.role !== "ADMIN" &&
      item.ownerId !== access.user.id
    ) {
      return NextResponse.json(
        { error: "You can view only your own items." },
        { status: 403 },
      );
    }

    return NextResponse.json(
      { item },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Studio workspace retrieval failed:", error);
    return NextResponse.json(
      { error: "Could not load workspace item." },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ type: string; id: string }> },
) {
  try {
    const { type: rawType, id } = await context.params;
    if (!validType(rawType)) {
      return NextResponse.json({ error: "Unknown workspace." }, { status: 404 });
    }
    const access = await studioUser();
    if ("response" in access) return access.response;

    const existing = await prisma.studioWorkspaceItem.findUnique({ where: { id } });
    if (!existing || existing.type !== rawType) {
      return NextResponse.json({ error: "Workspace item not found." }, { status: 404 });
    }
    if (access.user.role !== "ADMIN" && existing.ownerId !== access.user.id) {
      return NextResponse.json({ error: "You can edit only your own items." }, { status: 403 });
    }

    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    const data: {
      title?: string; body?: string; tags?: string[]; status?: string;
      partnerName?: string | null; partnerEmail?: string | null;
      visibility?: string; publishedAt?: Date | null;
    } = {};

    if (payload.title !== undefined) {
      if (typeof payload.title !== "string" || !payload.title.trim() || payload.title.trim().length > 180) {
        return NextResponse.json({ error: "Title must contain 1–180 characters." }, { status: 400 });
      }
      data.title = payload.title.trim();
    }
    if (payload.body !== undefined) {
      if (typeof payload.body !== "string" || payload.body.length > 20000) {
        return NextResponse.json({ error: "Description must be 20,000 characters or fewer." }, { status: 400 });
      }
      data.body = payload.body;
    }
    if (payload.tags !== undefined) {
      if (!Array.isArray(payload.tags) || payload.tags.length > 30 ||
          payload.tags.some((tag: unknown) => typeof tag !== "string" || tag.trim().length > 50)) {
        return NextResponse.json({ error: "Use up to 30 tags, each 50 characters or fewer." }, { status: 400 });
      }
      data.tags = payload.tags.map((tag: string) => tag.trim()).filter(Boolean);
    }
    if (payload.visibility !== undefined) {
      if (rawType !== "POST" || !["PUBLIC", "PRIVATE"].includes(payload.visibility)) {
        return NextResponse.json({ error: "Post visibility must be PUBLIC or PRIVATE." }, { status: 400 });
      }
      data.visibility = payload.visibility;
    }
    if (payload.status !== undefined) {
      if (!validStatus(rawType, payload.status)) {
        return NextResponse.json({ error: "Invalid status for this workspace." }, { status: 400 });
      }
      data.status = payload.status;
    }
    if (payload.partnerName !== undefined || payload.partnerEmail !== undefined) {
      if (rawType !== "COLLABORATION") {
        return NextResponse.json({ error: "Partner details are only available for collaborations." }, { status: 400 });
      }
      if (payload.partnerName !== undefined) {
        if (payload.partnerName !== null && (typeof payload.partnerName !== "string" || payload.partnerName.trim().length > 120)) {
          return NextResponse.json({ error: "Partner name is too long." }, { status: 400 });
        }
        data.partnerName = typeof payload.partnerName === "string" ? payload.partnerName.trim() || null : null;
      }
      if (payload.partnerEmail !== undefined) {
        const email = typeof payload.partnerEmail === "string" ? payload.partnerEmail.trim().toLowerCase() : "";
        if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
          return NextResponse.json({ error: "Enter a valid partner email." }, { status: 400 });
        }
        data.partnerEmail = email || null;
      }
    }
    if (rawType === "POST") {
      const targetStatus = data.status ?? existing.status;
      const targetVisibility = data.visibility ?? existing.visibility;
      data.publishedAt = targetStatus === "PUBLISHED" && targetVisibility === "PUBLIC"
        ? (existing.publishedAt ?? new Date()) : null;
    }
    if (!Object.keys(data).length) {
      return NextResponse.json({ error: "No changes supplied." }, { status: 400 });
    }

    const item = await prisma.studioWorkspaceItem.update({ where: { id }, data });
    return NextResponse.json({ item });
  } catch (error) {
    console.error("Studio workspace update failed:", error);
    return NextResponse.json({ error: "Could not update workspace item." }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ type: string; id: string }> },
) {
  try {
    const { type: rawType, id } = await context.params;
    if (!validType(rawType)) {
      return NextResponse.json({ error: "Unknown workspace." }, { status: 404 });
    }
    const access = await studioUser();
    if ("response" in access) return access.response;

    const existing = await prisma.studioWorkspaceItem.findUnique({ where: { id } });
    if (!existing || existing.type !== rawType) {
      return NextResponse.json({ error: "Workspace item not found." }, { status: 404 });
    }
    if (access.user.role !== "ADMIN" && existing.ownerId !== access.user.id) {
      return NextResponse.json({ error: "You can delete only your own items." }, { status: 403 });
    }
    await prisma.studioWorkspaceItem.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Studio workspace deletion failed:", error);
    return NextResponse.json({ error: "Could not delete workspace item." }, { status: 500 });
  }
}
