-- Add optional lineage for creator-authorized derivative videos.
-- Existing videos remain unchanged; no storage objects are modified.
ALTER TABLE "Video"
ADD COLUMN "remixOfId" TEXT;

CREATE INDEX "Video_remixOfId_idx"
ON "Video"("remixOfId");

ALTER TABLE "Video"
ADD CONSTRAINT "Video_remixOfId_fkey"
FOREIGN KEY ("remixOfId")
REFERENCES "Video"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;
