-- Additive VIEWERS TUBE AI Command Centre persistence migration.
CREATE TABLE "AIProviderProfile" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "accountHint" TEXT,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AIProviderProfile_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AIProviderProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AIProviderProfile_userId_provider_label_key" ON "AIProviderProfile"("userId", "provider", "label");
CREATE INDEX "AIProviderProfile_userId_provider_isDefault_idx" ON "AIProviderProfile"("userId", "provider", "isDefault");

CREATE TABLE "AIConversation" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "profileId" TEXT,
  "title" TEXT NOT NULL DEFAULT 'New conversation',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AIConversation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AIConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AIConversation_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "AIProviderProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "AIConversation_userId_provider_updatedAt_idx" ON "AIConversation"("userId", "provider", "updatedAt");
CREATE INDEX "AIConversation_profileId_idx" ON "AIConversation"("profileId");

CREATE TABLE "AIMessage" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AIMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AIMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AIConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AIMessage_conversationId_createdAt_idx" ON "AIMessage"("conversationId", "createdAt");

CREATE TABLE "AIChatAttachment" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "messageId" TEXT,
  "storageConnectionId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" BIGINT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AIChatAttachment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AIChatAttachment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AIChatAttachment_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AIConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AIChatAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "AIMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "AIChatAttachment_storageConnectionId_fkey" FOREIGN KEY ("storageConnectionId") REFERENCES "StorageConnection"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AIChatAttachment_objectKey_key" ON "AIChatAttachment"("objectKey");
CREATE INDEX "AIChatAttachment_userId_createdAt_idx" ON "AIChatAttachment"("userId", "createdAt");
CREATE INDEX "AIChatAttachment_conversationId_idx" ON "AIChatAttachment"("conversationId");
CREATE INDEX "AIChatAttachment_messageId_idx" ON "AIChatAttachment"("messageId");
