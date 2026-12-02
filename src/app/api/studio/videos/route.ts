import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isEligibleStudioUserById } from "@/lib/creator-access";
import { prisma } from "@/lib/prisma";


export async function GET() {
  const requestHeaders = await headers();

  try {
    const session = await auth.api.getSession({ headers: requestHeaders });
    if (session?.user?.id && !(await isEligibleStudioUserById(session.user.id))) {
      return NextResponse.json({ error: "Creator account is not eligible." }, { status: 403 });
    }
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, role: true },
    });

    if (!user || !["ADMIN", "CREATOR"].includes(user.role)) {
      return NextResponse.json({ error: "Admin or Creator access required." }, { status: 403 });
    }

    const videos = await prisma.video.findMany({
      where: user.role === "ADMIN"
        ? {}
        : { channel: { owner: { id: user.id } } },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        title: true,
        description: true,
        hashtags: true,
        videoTags: true,
        collaborators: true,
        isShort: true,
        status: true,
        visibility: true,
        scheduledAt: true,
        scheduledVisibility: true,
        language: true,
        category: true,
        thumbnailUrl: true,
        audience: true,
        ageRestricted: true,
        paidPromotion: true,
        brandPartnership: true,
        aiDisclosure: true,
        recordingDate: true,
        recordingLocation: true,
        license: true,
        embeddingAllowed: true,
        notificationsEnabled: true,
        remixAllowed: true,
        commentsEnabled: true,
        createdAt: true,
        channel: { select: { name: true, owner: { select: { id: true, displayName: true } } } },
        storageConnection: { select: { label: true, bucketName: true } },
        transcodeJob: { select: { status: true } },
        _count: { select: { renditions: true, comments: true, likes: { where: { reaction: "LIKE" } } } },
      },
    });

    return NextResponse.json({
      role: user.role,
      videos: videos.map((video) => ({
        ...video,
        thumbnailUrl: video.thumbnailUrl || (video.status === "READY"
          ? `/api/videos/${encodeURIComponent(video.id)}/thumbnail`
          : null),
        createdAt: video.createdAt.toISOString(),
        recordingDate: video.recordingDate?.toISOString() ?? null,
        ownerName: video.channel.owner.displayName,
        channelName: video.channel.name,
        storageLabel: video.storageConnection?.label || video.storageConnection?.bucketName || "No storage connection",
        renditionCount: video._count.renditions,
        commentCount: video._count.comments,
        likeCount: video._count.likes,
      })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Studio video listing failed:", error);
    const diagnostic = error instanceof Error
      ? `${error.name}: ${error.message}`
      : String(error);
    return NextResponse.json({
      error: "Could not load Studio videos.",
      ...(process.env.NODE_ENV !== "production"
        ? { diagnostic }
        : {}),
    }, { status: 500 });
  }
}
