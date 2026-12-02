import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";


export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", database: "connected" });
  } catch (error) {
    const e = error instanceof Error ? error : new Error(String(error));
    console.error("[health] Prisma database error:", e.name, e.message, e.stack);
    return NextResponse.json(
      { status: "error", database: "unavailable", diagnostic: {
        name: e.name, message: e.message, stack: (e.stack || "").slice(0, 1800)
      }},
      { status: 503 }
    );
  }
}
