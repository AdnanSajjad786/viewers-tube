-- Independent searchable tags and per-video collaborator credits.
ALTER TABLE "Video"
  ADD COLUMN IF NOT EXISTS "videoTags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "collaborators" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "Video_videoTags_gin_idx"
  ON "Video" USING GIN ("videoTags");
