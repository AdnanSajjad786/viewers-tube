CREATE TABLE IF NOT EXISTS "CreatorSocialConnection" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "providerAccountId" TEXT,
  "displayName" TEXT,
  "accessTokenEncrypted" TEXT,
  "refreshTokenEncrypted" TEXT,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" TEXT NOT NULL DEFAULT 'pending_credentials',
  "accessTokenExpiresAt" TIMESTAMP(3),
  "refreshTokenExpiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CreatorSocialConnection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CreatorSocialConnection_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "CreatorSocialConnection_userId_provider_idx"
  ON "CreatorSocialConnection"("userId", "provider");
CREATE INDEX IF NOT EXISTS "CreatorSocialConnection_provider_status_idx"
  ON "CreatorSocialConnection"("provider", "status");

CREATE TABLE IF NOT EXISTS "SocialOAuthState" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "stateHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SocialOAuthState_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SocialOAuthState_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "SocialOAuthState_stateHash_key"
  ON "SocialOAuthState"("stateHash");
CREATE INDEX IF NOT EXISTS "SocialOAuthState_userId_provider_expiresAt_idx"
  ON "SocialOAuthState"("userId", "provider", "expiresAt");

CREATE TABLE IF NOT EXISTS "SocialPublishJob" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "videoId" TEXT,
  "provider" TEXT NOT NULL,
  "connectionId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'queued',
  "idempotencyKey" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "scheduledAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SocialPublishJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SocialPublishJob_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "SocialPublishJob_idempotencyKey_key"
  ON "SocialPublishJob"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "SocialPublishJob_userId_status_createdAt_idx"
  ON "SocialPublishJob"("userId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "SocialPublishJob_connectionId_idx"
  ON "SocialPublishJob"("connectionId");

ALTER TABLE "SocialOAuthState" ADD COLUMN IF NOT EXISTS "codeVerifierEncrypted" TEXT;
