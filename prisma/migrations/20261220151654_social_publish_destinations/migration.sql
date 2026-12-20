/*
  Warnings:

  - You are about to drop the `AssistantKnowledgeEntry` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `AssistantKnowledgeVersion` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "AssistantKnowledgeVersion" DROP CONSTRAINT "AssistantKnowledgeVersion_entryId_fkey";

-- DropIndex
DROP INDEX "Video_videoTags_gin_idx";

-- AlterTable
ALTER TABLE "CreatorSocialConnection" ADD COLUMN     "destinationMetadataEncrypted" TEXT,
ADD COLUMN     "providerUserId" TEXT;

-- AlterTable
ALTER TABLE "SocialPublishJob" ADD COLUMN     "consentedAt" TIMESTAMP(3),
ADD COLUMN     "destinationId" TEXT,
ADD COLUMN     "destinationType" TEXT,
ADD COLUMN     "externalStatus" TEXT,
ADD COLUMN     "publishOptions" JSONB;

-- DropTable
DROP TABLE "AssistantKnowledgeEntry";

-- DropTable
DROP TABLE "AssistantKnowledgeVersion";

-- CreateIndex
CREATE INDEX "CreatorSocialConnection_providerUserId_idx" ON "CreatorSocialConnection"("providerUserId");
