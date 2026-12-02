-- CreateTable
CREATE TABLE "Bookmark" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "VideoProvider" NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "videoId" TEXT,
    "externalVideoId" TEXT,
    "title" TEXT NOT NULL,
    "creator" TEXT NOT NULL,
    "description" TEXT,
    "thumbnailUrl" TEXT,
    "canonicalUrl" TEXT NOT NULL,
    "collectionName" TEXT NOT NULL DEFAULT 'Watch later',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Bookmark_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Bookmark_userId_collectionName_createdAt_idx" ON "Bookmark"("userId", "collectionName", "createdAt");

-- CreateIndex
CREATE INDEX "Bookmark_videoId_idx" ON "Bookmark"("videoId");

-- CreateIndex
CREATE INDEX "Bookmark_provider_externalVideoId_idx" ON "Bookmark"("provider", "externalVideoId");

-- CreateIndex
CREATE UNIQUE INDEX "Bookmark_userId_sourceKey_key" ON "Bookmark"("userId", "sourceKey");

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;
