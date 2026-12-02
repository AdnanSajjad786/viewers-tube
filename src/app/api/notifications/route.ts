import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function userId() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });

export async function GET() {
  try {
    const id = await userId();
    if (!id) return json({ error: "Please sign in." }, 401);
    const [items, unread] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: id },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.notification.count({ where: { userId: id, readAt: null } }),
    ]);
    return json({ notifications: items, unread });
  } catch (e) {
    console.error("[notifications] GET:", e);
    return json({ error: "Unable to load notifications." }, 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const id = await userId();
    if (!id) return json({ error: "Please sign in." }, 401);
    const body = await request.json().catch(() => null);
    if (body?.all === true) {
      await prisma.notification.updateMany({
        where: { userId: id, readAt: null },
        data: { readAt: new Date() },
      });
    } else if (typeof body?.id === "string") {
      await prisma.notification.updateMany({
        where: { id: body.id, userId: id },
        data: { readAt: new Date() },
      });
    } else return json({ error: "Specify a notification or all: true." }, 400);
    return json({ success: true });
  } catch (e) {
    console.error("[notifications] PATCH:", e);
    return json({ error: "Unable to update notification." }, 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const id = await userId();
    if (!id) return json({ error: "Please sign in." }, 401);
    const body = await request.json().catch(() => null);
    if (body?.all === true) {
      await prisma.notification.deleteMany({ where: { userId: id } });
    } else if (typeof body?.id === "string") {
      await prisma.notification.deleteMany({
        where: { id: body.id, userId: id },
      });
    } else return json({ error: "Specify a notification or all: true." }, 400);
    return json({ success: true });
  } catch (e) {
    console.error("[notifications] DELETE:", e);
    return json({ error: "Unable to delete notification." }, 500);
  }
}
