CREATE TABLE "VideoElement" (
    "id" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "targetVideoId" TEXT,
    "targetUrl" TEXT,
    "startMs" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL DEFAULT 10000,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoElement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VideoElement_type_check" CHECK ("type" IN ('CARD', 'END_SCREEN_VIDEO', 'END_SCREEN_LINK')),
    CONSTRAINT "VideoElement_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "VideoElement_videoId_position_idx" ON "VideoElement"("videoId", "position");
CREATE INDEX "VideoElement_targetVideoId_idx" ON "VideoElement"("targetVideoId");
