CREATE TABLE "LiveStreamInvite" (
  "id" TEXT NOT NULL,
  "streamId" TEXT NOT NULL,
  "invitedById" TEXT NOT NULL,
  "invitedEmail" TEXT,
  "tokenHash" TEXT NOT NULL,
  "canPublish" BOOLEAN NOT NULL DEFAULT false,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "acceptedById" TEXT,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LiveStreamInvite_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LiveStreamInvite_tokenHash_key" ON "LiveStreamInvite"("tokenHash");
CREATE INDEX "LiveStreamInvite_streamId_expiresAt_idx" ON "LiveStreamInvite"("streamId", "expiresAt");
CREATE INDEX "LiveStreamInvite_invitedById_idx" ON "LiveStreamInvite"("invitedById");
CREATE INDEX "LiveStreamInvite_acceptedById_idx" ON "LiveStreamInvite"("acceptedById");
ALTER TABLE "LiveStreamInvite" ADD CONSTRAINT "LiveStreamInvite_streamId_fkey"
  FOREIGN KEY ("streamId") REFERENCES "LiveStream"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveStreamInvite" ADD CONSTRAINT "LiveStreamInvite_invitedById_fkey"
  FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveStreamInvite" ADD CONSTRAINT "LiveStreamInvite_acceptedById_fkey"
  FOREIGN KEY ("acceptedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
