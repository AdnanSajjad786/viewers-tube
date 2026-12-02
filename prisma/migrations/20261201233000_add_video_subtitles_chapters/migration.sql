CREATE TABLE "VideoSubtitle" (
    "id" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "languageCode" TEXT NOT NULL,
    "languageName" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoSubtitle_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "VideoSubtitle_videoId_languageCode_idx"
ON "VideoSubtitle"("videoId", "languageCode");

ALTER TABLE "VideoSubtitle"
ADD CONSTRAINT "VideoSubtitle_videoId_fkey"
FOREIGN KEY ("videoId") REFERENCES "Video"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "VideoChapter" (
    "id" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startMs" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoChapter_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VideoChapter_videoId_position_key"
ON "VideoChapter"("videoId", "position");

CREATE INDEX "VideoChapter_videoId_startMs_idx"
ON "VideoChapter"("videoId", "startMs");

ALTER TABLE "VideoChapter"
ADD CONSTRAINT "VideoChapter_videoId_fkey"
FOREIGN KEY ("videoId") REFERENCES "Video"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
