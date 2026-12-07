-- rt339: AI Video (Ngọc's video desk). Every table carries tenantId and cascades with the salon.
CREATE TABLE IF NOT EXISTS "av_projects" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "mode" TEXT NOT NULL DEFAULT 'talking_head',
    "template" TEXT NOT NULL DEFAULT '',
    "ownerUserId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "stage" TEXT NOT NULL DEFAULT '',
    "lockUntil" TIMESTAMP(3),
    "error" TEXT NOT NULL DEFAULT '',
    "brief" TEXT NOT NULL DEFAULT '',
    "targetSec" INTEGER NOT NULL DEFAULT 30,
    "language" TEXT NOT NULL DEFAULT 'vi',
    "brand" JSONB NOT NULL DEFAULT '{}',
    "currentVersion" INTEGER NOT NULL DEFAULT 0,
    "taskId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "av_projects_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "av_projects_tenantId_updatedAt_idx" ON "av_projects"("tenantId", "updatedAt");
CREATE INDEX IF NOT EXISTS "av_projects_status_lockUntil_idx" ON "av_projects"("status", "lockUntil");

CREATE TABLE IF NOT EXISTS "av_footage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "idx" INTEGER NOT NULL DEFAULT 0,
    "fileName" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL DEFAULT '',
    "mime" TEXT NOT NULL DEFAULT '',
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "width" INTEGER NOT NULL DEFAULT 0,
    "height" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ready',
    "sttId" TEXT NOT NULL DEFAULT '',
    "sttStatus" TEXT NOT NULL DEFAULT '',
    "sttModel" TEXT NOT NULL DEFAULT '',
    "language" TEXT NOT NULL DEFAULT '',
    "transcript" TEXT NOT NULL DEFAULT '',
    "words" JSONB NOT NULL DEFAULT '[]',
    "audioSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "av_footage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "av_footage_tenantId_projectId_idx_idx" ON "av_footage"("tenantId", "projectId", "idx");

CREATE TABLE IF NOT EXISTS "av_versions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "script" JSONB NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'ai',
    "parentVersion" INTEGER,
    "note" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "av_versions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "av_versions_projectId_version_key" ON "av_versions"("projectId", "version");
CREATE INDEX IF NOT EXISTS "av_versions_tenantId_projectId_idx" ON "av_versions"("tenantId", "projectId");

CREATE TABLE IF NOT EXISTS "av_chat" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL DEFAULT '',
    "versionBefore" INTEGER,
    "versionAfter" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ok',
    "error" TEXT NOT NULL DEFAULT '',
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "av_chat_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "av_chat_tenantId_projectId_createdAt_idx" ON "av_chat"("tenantId", "projectId", "createdAt");

CREATE TABLE IF NOT EXISTS "av_renders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "url" TEXT NOT NULL DEFAULT '',
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "av_renders_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "av_renders_tenantId_projectId_createdAt_idx" ON "av_renders"("tenantId", "projectId", "createdAt");

CREATE TABLE IF NOT EXISTS "av_usage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT,
    "kind" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unit" TEXT NOT NULL DEFAULT '',
    "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "meta" JSONB NOT NULL DEFAULT '{}',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "av_usage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "av_usage_tenantId_createdAt_idx" ON "av_usage"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "av_usage_projectId_idx" ON "av_usage"("projectId");

DO $$ BEGIN
  ALTER TABLE "av_projects" ADD CONSTRAINT "av_projects_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "av_footage" ADD CONSTRAINT "av_footage_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "av_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "av_versions" ADD CONSTRAINT "av_versions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "av_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "av_chat" ADD CONSTRAINT "av_chat_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "av_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "av_renders" ADD CONSTRAINT "av_renders_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "av_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
