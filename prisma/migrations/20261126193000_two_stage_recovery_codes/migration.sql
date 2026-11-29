ALTER TABLE "IdentityRecoveryCode"
  ADD COLUMN "activatedAt" TIMESTAMP(3),
  ADD COLUMN "generationTokenHash" TEXT;

UPDATE "IdentityRecoveryCode"
SET "activatedAt" = "createdAt"
WHERE "usedAt" IS NULL;

CREATE INDEX "IdentityRecoveryCode_userId_accountType_activatedAt_idx"
  ON "IdentityRecoveryCode"("userId", "accountType", "activatedAt");

CREATE INDEX "IdentityRecoveryCode_generationTokenHash_idx"
  ON "IdentityRecoveryCode"("generationTokenHash");
