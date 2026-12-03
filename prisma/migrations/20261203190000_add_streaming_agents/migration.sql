CREATE TABLE "StreamingAgent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceName" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StreamingAgent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StreamingAgentPairingCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StreamingAgentPairingCode_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "LiveRelay"
    ADD COLUMN "agentId" TEXT,
    ADD COLUMN "leaseExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "StreamingAgent_tokenHash_key"
    ON "StreamingAgent"("tokenHash");

CREATE INDEX "StreamingAgent_userId_disabledAt_idx"
    ON "StreamingAgent"("userId", "disabledAt");

CREATE INDEX "StreamingAgent_lastSeenAt_idx"
    ON "StreamingAgent"("lastSeenAt");

CREATE UNIQUE INDEX "StreamingAgentPairingCode_codeHash_key"
    ON "StreamingAgentPairingCode"("codeHash");

CREATE INDEX "StreamingAgentPairingCode_userId_expiresAt_idx"
    ON "StreamingAgentPairingCode"("userId", "expiresAt");

CREATE INDEX "StreamingAgentPairingCode_expiresAt_idx"
    ON "StreamingAgentPairingCode"("expiresAt");

CREATE INDEX "LiveRelay_agentId_idx"
    ON "LiveRelay"("agentId");

ALTER TABLE "StreamingAgent"
    ADD CONSTRAINT "StreamingAgent_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StreamingAgentPairingCode"
    ADD CONSTRAINT "StreamingAgentPairingCode_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LiveRelay"
    ADD CONSTRAINT "LiveRelay_agentId_fkey"
    FOREIGN KEY ("agentId") REFERENCES "StreamingAgent"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
