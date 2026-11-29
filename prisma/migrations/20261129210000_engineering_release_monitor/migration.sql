-- Additive Engineering Control Centre release history.
-- Intentionally NOT applied to any database by this command.
CREATE TABLE "EngineeringRelease" (
  "id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'RUNNING',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "gitBranch" TEXT,
  "gitCommit" TEXT,
  "summary" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EngineeringRelease_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EngineeringRelease_status_startedAt_idx"
  ON "EngineeringRelease"("status", "startedAt");
CREATE INDEX "EngineeringRelease_completedAt_idx"
  ON "EngineeringRelease"("completedAt");

CREATE TABLE "EngineeringReleaseGate" (
  "id" TEXT NOT NULL,
  "releaseId" TEXT NOT NULL,
  "gateNumber" INTEGER NOT NULL,
  "gateKey" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "output" TEXT,
  "error" TEXT,
  "evidence" JSONB,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EngineeringReleaseGate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EngineeringReleaseGate_releaseId_fkey"
    FOREIGN KEY ("releaseId") REFERENCES "EngineeringRelease"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EngineeringReleaseGate_releaseId_gateNumber_key"
  ON "EngineeringReleaseGate"("releaseId", "gateNumber");
CREATE INDEX "EngineeringReleaseGate_releaseId_status_idx"
  ON "EngineeringReleaseGate"("releaseId", "status");

CREATE TABLE "EngineeringGateAttempt" (
  "id" TEXT NOT NULL,
  "gateId" TEXT NOT NULL,
  "attempt" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "output" TEXT,
  "error" TEXT,
  "evidence" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EngineeringGateAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EngineeringGateAttempt_gateId_fkey"
    FOREIGN KEY ("gateId") REFERENCES "EngineeringReleaseGate"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EngineeringGateAttempt_gateId_attempt_key"
  ON "EngineeringGateAttempt"("gateId", "attempt");
CREATE INDEX "EngineeringGateAttempt_gateId_createdAt_idx"
  ON "EngineeringGateAttempt"("gateId", "createdAt");

-- Enforce one active release even if two administrators start simultaneously.
CREATE UNIQUE INDEX "EngineeringRelease_one_active_idx"
  ON "EngineeringRelease"("status")
  WHERE "status" = 'RUNNING';
