CREATE TABLE "IdentityUpdateChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "newEmail" TEXT,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IdentityUpdateChallenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "IdentityUpdateChallenge_userId_accountType_usedAt_idx"
ON "IdentityUpdateChallenge"("userId", "accountType", "usedAt");

CREATE INDEX "IdentityUpdateChallenge_newEmail_idx"
ON "IdentityUpdateChallenge"("newEmail");

CREATE INDEX "IdentityUpdateChallenge_expiresAt_idx"
ON "IdentityUpdateChallenge"("expiresAt");

ALTER TABLE "IdentityUpdateChallenge"
ADD CONSTRAINT "IdentityUpdateChallenge_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
