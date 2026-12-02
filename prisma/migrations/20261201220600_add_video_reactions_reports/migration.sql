-- Preserve every existing VideoLike row as a LIKE.
ALTER TABLE "VideoLike"
ADD COLUMN "reaction" TEXT NOT NULL DEFAULT 'LIKE';

CREATE INDEX "VideoLike_videoId_reaction_idx"
ON "VideoLike"("videoId", "reaction");

-- Viewer-submitted video reports.
CREATE TABLE "VideoReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewerNote" TEXT,
    CONSTRAINT "VideoReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VideoReport_videoId_status_createdAt_idx"
ON "VideoReport"("videoId", "status", "createdAt");

CREATE INDEX "VideoReport_userId_createdAt_idx"
ON "VideoReport"("userId", "createdAt");

ALTER TABLE "VideoReport"
ADD CONSTRAINT "VideoReport_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VideoReport"
ADD CONSTRAINT "VideoReport_videoId_fkey"
FOREIGN KEY ("videoId") REFERENCES "Video"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
