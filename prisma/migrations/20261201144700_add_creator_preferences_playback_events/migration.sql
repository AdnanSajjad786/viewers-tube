-- AlterTable
ALTER TABLE "User" ADD COLUMN     "creatorCommentsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "creatorDefaultLanguage" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "creatorDefaultVisibility" TEXT NOT NULL DEFAULT 'PUBLIC',
ADD COLUMN     "notifyLiveEvents" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyPublishing" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifyUploadStatus" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "VideoPlaybackEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "sessionKey" TEXT NOT NULL,
    "watchedSeconds" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoPlaybackEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VideoPlaybackEvent_videoId_startedAt_idx" ON "VideoPlaybackEvent"("videoId", "startedAt");

-- CreateIndex
CREATE INDEX "VideoPlaybackEvent_userId_startedAt_idx" ON "VideoPlaybackEvent"("userId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "VideoPlaybackEvent_userId_videoId_sessionKey_key" ON "VideoPlaybackEvent"("userId", "videoId", "sessionKey");

-- AddForeignKey
ALTER TABLE "VideoPlaybackEvent" ADD CONSTRAINT "VideoPlaybackEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoPlaybackEvent" ADD CONSTRAINT "VideoPlaybackEvent_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;
