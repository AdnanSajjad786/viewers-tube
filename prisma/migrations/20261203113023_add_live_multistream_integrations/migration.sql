-- CreateEnum
CREATE TYPE "LiveRelayDestination" AS ENUM ('TWITCH', 'ONESTREAM');

-- CreateEnum
CREATE TYPE "LiveRelayStatus" AS ENUM ('IDLE', 'STARTING', 'RUNNING', 'FAILED', 'STOPPED');

-- DropIndex
DROP INDEX "Video_videoTags_gin_idx";

-- CreateTable
CREATE TABLE "TwitchConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "twitchUserId" TEXT NOT NULL,
    "twitchLogin" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "encryptedAccessToken" TEXT NOT NULL,
    "encryptedRefreshToken" TEXT NOT NULL,
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TwitchConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OneStreamConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'OneStream Live',
    "encryptedTargetUrl" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OneStreamConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LiveRelay" (
    "id" TEXT NOT NULL,
    "liveStreamId" TEXT NOT NULL,
    "destination" "LiveRelayDestination" NOT NULL,
    "status" "LiveRelayStatus" NOT NULL DEFAULT 'IDLE',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "startedAt" TIMESTAMP(3),
    "stoppedAt" TIMESTAMP(3),
    "lastStartedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiveRelay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TwitchConnection_userId_key" ON "TwitchConnection"("userId");

-- CreateIndex
CREATE INDEX "TwitchConnection_twitchUserId_idx" ON "TwitchConnection"("twitchUserId");

-- CreateIndex
CREATE INDEX "TwitchConnection_accessTokenExpiresAt_idx" ON "TwitchConnection"("accessTokenExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "OneStreamConnection_userId_key" ON "OneStreamConnection"("userId");

-- CreateIndex
CREATE INDEX "OneStreamConnection_enabled_idx" ON "OneStreamConnection"("enabled");

-- CreateIndex
CREATE INDEX "LiveRelay_enabled_status_idx" ON "LiveRelay"("enabled", "status");

-- CreateIndex
CREATE INDEX "LiveRelay_liveStreamId_enabled_idx" ON "LiveRelay"("liveStreamId", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "LiveRelay_liveStreamId_destination_key" ON "LiveRelay"("liveStreamId", "destination");

-- AddForeignKey
ALTER TABLE "TwitchConnection" ADD CONSTRAINT "TwitchConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OneStreamConnection" ADD CONSTRAINT "OneStreamConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiveRelay" ADD CONSTRAINT "LiveRelay_liveStreamId_fkey" FOREIGN KEY ("liveStreamId") REFERENCES "LiveStream"("id") ON DELETE CASCADE ON UPDATE CASCADE;
