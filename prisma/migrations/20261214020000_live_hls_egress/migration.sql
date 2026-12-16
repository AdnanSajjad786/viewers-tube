ALTER TABLE "LiveStream"
  ADD COLUMN "hlsEgressId" TEXT,
  ADD COLUMN "hlsStorageConnectionId" TEXT,
  ADD COLUMN "hlsObjectPrefix" TEXT,
  ADD COLUMN "hlsLivePlaylistKey" TEXT;

CREATE UNIQUE INDEX "LiveStream_hlsEgressId_key" ON "LiveStream"("hlsEgressId");
CREATE INDEX "LiveStream_hlsStorageConnectionId_idx" ON "LiveStream"("hlsStorageConnectionId");

ALTER TABLE "LiveStream"
  ADD CONSTRAINT "LiveStream_hlsStorageConnectionId_fkey"
  FOREIGN KEY ("hlsStorageConnectionId") REFERENCES "StorageConnection"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
