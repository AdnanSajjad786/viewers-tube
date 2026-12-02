import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = await request.json();
    if (typeof body.videoId !== "string" || body.videoId.length > 100) {
      return NextResponse.json({ error: "Invalid video ID." }, { status: 400 });
    }

    const result = await prisma.video.updateMany({
      where: {
        id: body.videoId,
        status: "PROCESSING",
        channel: { owner: { id: session.user.id } },
        transcodeJob: { is: null },
      },
      data: { status: "FAILED" },
    });

    return NextResponse.json({ success: true, updated: result.count });
  } catch (error) {
    console.error("Upload cancellation cleanup failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not clean up upload record." }, { status: 500 });
  }
}
