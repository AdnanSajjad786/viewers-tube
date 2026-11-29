-- VIEWERS TUBE identity recovery foundation. This migration is generated for review only.
-- Do not apply to Neon/production without separate approval.
CREATE TABLE "IdentityRecoveryCode" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "accountType" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IdentityRecoveryCode_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "IdentityRecoverySession" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "accountType" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL, "usedAt" TIMESTAMP(3),
  "ipAddress" TEXT, "userAgent" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IdentityRecoverySession_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "IdentityRecoveryChallenge" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "accountType" TEXT NOT NULL,
  "newEmail" TEXT NOT NULL, "codeHash" TEXT NOT NULL, "attempts" INTEGER NOT NULL DEFAULT 0, "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IdentityRecoveryChallenge_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "IdentityRecoveryAudit" (
  "id" TEXT NOT NULL, "userId" TEXT, "accountType" TEXT NOT NULL, "action" TEXT NOT NULL,
  "ipAddress" TEXT, "userAgent" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IdentityRecoveryAudit_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "IdentityRecoveryAttempt" (
  "id" TEXT NOT NULL, "keyHash" TEXT NOT NULL, "attempts" INTEGER NOT NULL DEFAULT 0,
  "windowStartedAt" TIMESTAMP(3) NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "IdentityRecoveryAttempt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IdentityRecoveryCode_codeHash_key" ON "IdentityRecoveryCode"("codeHash");
CREATE INDEX "IdentityRecoveryCode_userId_accountType_usedAt_idx" ON "IdentityRecoveryCode"("userId", "accountType", "usedAt");
CREATE INDEX "IdentityRecoveryCode_expiresAt_idx" ON "IdentityRecoveryCode"("expiresAt");
CREATE UNIQUE INDEX "IdentityRecoverySession_tokenHash_key" ON "IdentityRecoverySession"("tokenHash");
CREATE INDEX "IdentityRecoverySession_userId_accountType_usedAt_idx" ON "IdentityRecoverySession"("userId", "accountType", "usedAt");
CREATE INDEX "IdentityRecoverySession_expiresAt_idx" ON "IdentityRecoverySession"("expiresAt");
CREATE INDEX "IdentityRecoveryChallenge_userId_accountType_usedAt_idx" ON "IdentityRecoveryChallenge"("userId", "accountType", "usedAt");
CREATE INDEX "IdentityRecoveryChallenge_newEmail_idx" ON "IdentityRecoveryChallenge"("newEmail");
CREATE INDEX "IdentityRecoveryChallenge_expiresAt_idx" ON "IdentityRecoveryChallenge"("expiresAt");
CREATE INDEX "IdentityRecoveryAudit_userId_createdAt_idx" ON "IdentityRecoveryAudit"("userId", "createdAt");
CREATE INDEX "IdentityRecoveryAudit_accountType_action_createdAt_idx" ON "IdentityRecoveryAudit"("accountType", "action", "createdAt");
CREATE UNIQUE INDEX "IdentityRecoveryAttempt_keyHash_key" ON "IdentityRecoveryAttempt"("keyHash");
CREATE INDEX "IdentityRecoveryAttempt_windowStartedAt_idx" ON "IdentityRecoveryAttempt"("windowStartedAt");
ALTER TABLE "IdentityRecoveryCode" ADD CONSTRAINT "IdentityRecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IdentityRecoverySession" ADD CONSTRAINT "IdentityRecoverySession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IdentityRecoveryChallenge" ADD CONSTRAINT "IdentityRecoveryChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IdentityRecoveryAudit" ADD CONSTRAINT "IdentityRecoveryAudit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
