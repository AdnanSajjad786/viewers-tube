-- Shared atomic daily YouTube search.list quota counter.
-- One row per Google quota day (America/Los_Angeles).
CREATE TABLE "YouTubeSearchQuota" (
    "dayKey" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "YouTubeSearchQuota_pkey" PRIMARY KEY ("dayKey"),
    CONSTRAINT "YouTubeSearchQuota_count_check" CHECK ("count" >= 0)
);
