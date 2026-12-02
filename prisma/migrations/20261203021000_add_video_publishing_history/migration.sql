CREATE TABLE IF NOT EXISTS "VideoPublishingEvent" (
  "id" TEXT NOT NULL,
  "videoId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "previousVisibility" "VideoVisibility" NOT NULL,
  "previousScheduledAt" TIMESTAMP(3),
  "previousScheduledVisibility" "VideoVisibility",
  "newVisibility" "VideoVisibility" NOT NULL,
  "newScheduledAt" TIMESTAMP(3),
  "newScheduledVisibility" "VideoVisibility",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "rolledBackAt" TIMESTAMP(3),
  CONSTRAINT "VideoPublishingEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VideoPublishingEvent_videoId_fkey"
    FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "VideoPublishingEvent_videoId_createdAt_idx"
  ON "VideoPublishingEvent"("videoId", "createdAt");
CREATE INDEX IF NOT EXISTS "VideoPublishingEvent_actorId_createdAt_idx"
  ON "VideoPublishingEvent"("actorId", "createdAt");
