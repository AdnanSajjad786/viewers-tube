CREATE TABLE "AssistantKnowledgeEntry" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdBy" TEXT NOT NULL,
  "updatedBy" TEXT NOT NULL,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssistantKnowledgeEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantKnowledgeEntry_visibility_check"
    CHECK ("visibility" IN ('PUBLIC','PRIVATE')),
  CONSTRAINT "AssistantKnowledgeEntry_status_check"
    CHECK ("status" IN ('DRAFT','APPROVED','ARCHIVED'))
);

CREATE TABLE "AssistantKnowledgeVersion" (
  "id" TEXT NOT NULL,
  "entryId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "visibility" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssistantKnowledgeVersion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantKnowledgeVersion_entry_version_key"
    UNIQUE ("entryId","version"),
  CONSTRAINT "AssistantKnowledgeVersion_entryId_fkey"
    FOREIGN KEY ("entryId") REFERENCES "AssistantKnowledgeEntry"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "AssistantKnowledgeEntry_status_visibility_idx"
  ON "AssistantKnowledgeEntry"("status","visibility");
CREATE INDEX "AssistantKnowledgeEntry_updatedAt_idx"
  ON "AssistantKnowledgeEntry"("updatedAt");
CREATE INDEX "AssistantKnowledgeVersion_entryId_createdAt_idx"
  ON "AssistantKnowledgeVersion"("entryId","createdAt");
