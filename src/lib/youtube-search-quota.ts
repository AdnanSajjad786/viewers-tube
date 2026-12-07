import { getPrismaClient } from "@/lib/prisma";

const DAILY_YOUTUBE_SEARCH_LIMIT = 70;

/**
 * Reserves one YouTube search.list request against the shared daily budget.
 * The quota day is calculated using America/Los_Angeles, matching Google's
 * daily YouTube API quota reset timezone.
 *
 * A failed database reservation fails closed: no YouTube search is sent.
 */
export async function reserveYouTubeSearchQuota(): Promise<boolean> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const part = (name: string) =>
    parts.find((item) => item.type === name)?.value;

  const year = part("year");
  const month = part("month");
  const day = part("day");

  if (!year || !month || !day) {
    throw new Error("Could not determine the YouTube quota reset date.");
  }

  const dayKey = `${year}-${month}-${day}`;
  const prisma = await getPrismaClient();

  const rows = await prisma.$queryRawUnsafe<Array<{ count: number }>>(
    `INSERT INTO "YouTubeSearchQuota" ("dayKey", "count", "updatedAt")
     VALUES ($1, 1, NOW())
     ON CONFLICT ("dayKey")
     DO UPDATE SET
       "count" = "YouTubeSearchQuota"."count" + 1,
       "updatedAt" = NOW()
     WHERE "YouTubeSearchQuota"."count" < $2
     RETURNING "count"`,
    dayKey,
    DAILY_YOUTUBE_SEARCH_LIMIT
  );

  return rows.length === 1;
}
