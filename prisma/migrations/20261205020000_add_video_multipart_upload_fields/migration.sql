ALTER TABLE "Video"
  ADD COLUMN "multipartUploadId" TEXT,
  ADD COLUMN "multipartPartSize" INTEGER,
  ADD COLUMN "multipartExpiresAt" TIMESTAMP(3);
