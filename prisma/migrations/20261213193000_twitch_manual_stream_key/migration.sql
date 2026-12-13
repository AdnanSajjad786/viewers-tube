CREATE TABLE "TwitchManualStreamKey" (
    "userId" TEXT NOT NULL,
    "encryptedStreamKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TwitchManualStreamKey_pkey" PRIMARY KEY ("userId")
);

ALTER TABLE "TwitchManualStreamKey"
ADD CONSTRAINT "TwitchManualStreamKey_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
