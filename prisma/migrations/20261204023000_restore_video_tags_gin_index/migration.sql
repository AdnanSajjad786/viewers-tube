-- Restore the video-tags GIN index removed by the earlier multistream migration.
CREATE INDEX IF NOT EXISTS "Video_videoTags_gin_idx"
ON "Video" USING GIN ("videoTags");
