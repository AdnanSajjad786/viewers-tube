CREATE TYPE "StudioWorkspaceType" AS ENUM ('POST', 'COLLABORATION', 'IDEA');

CREATE TABLE "StudioWorkspaceItem" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "type" "StudioWorkspaceType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "partnerName" TEXT,
    "partnerEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StudioWorkspaceItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StudioWorkspaceItem_ownerId_type_updatedAt_idx"
ON "StudioWorkspaceItem"("ownerId", "type", "updatedAt");

CREATE INDEX "StudioWorkspaceItem_type_status_updatedAt_idx"
ON "StudioWorkspaceItem"("type", "status", "updatedAt");

CREATE INDEX "StudioWorkspaceItem_partnerEmail_idx"
ON "StudioWorkspaceItem"("partnerEmail");

ALTER TABLE "StudioWorkspaceItem"
ADD CONSTRAINT "StudioWorkspaceItem_ownerId_fkey"
FOREIGN KEY ("ownerId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

 
ALTER TABLE "StudioWorkspaceItem"
ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
ADD COLUMN "publishedAt" TIMESTAMP(3);

CREATE INDEX "StudioWorkspaceItem_type_status_visibility_publishedAt_idx"
ON "StudioWorkspaceItem"("type", "status", "visibility", "publishedAt");
