import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const SITE_ORIGIN = "https://web.adnansajjadnew786.workers.dev";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const videos = await prisma.video.findMany({
    where: {
      status: "READY",
      visibility: "PUBLIC",
      removedAt: null,
      OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }],
      storageConnection: { is: { status: "VERIFIED" } },
      channel: {
        is: {
          owner: { is: { creatorTerminatedAt: null } },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 45000,
    select: {
      id: true,
      updatedAt: true,
    },
  });

  return [
    {
      url: SITE_ORIGIN,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    ...videos.map((video) => ({
      url: `${SITE_ORIGIN}/watch?provider=viewers_tube&id=${encodeURIComponent(video.id)}`,
      lastModified: video.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
