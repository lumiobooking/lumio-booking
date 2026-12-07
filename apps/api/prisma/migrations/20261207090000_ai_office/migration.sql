-- rt329: AI office (unannounced, hidden behind the 'aiOffice' feature switch).
CREATE TABLE IF NOT EXISTS "ai_agents" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "autonomy" TEXT NOT NULL DEFAULT 'ask',
    "on" BOOLEAN NOT NULL DEFAULT true,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_agents_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ai_agents_tenantId_key_key" ON "ai_agents"("tenantId", "key");
CREATE INDEX IF NOT EXISTS "ai_agents_tenantId_idx" ON "ai_agents"("tenantId");

CREATE TABLE IF NOT EXISTS "ai_tasks" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "agentKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "payload" JSONB NOT NULL DEFAULT '{}',
    "link" TEXT,
    "createdBy" TEXT,
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_tasks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ai_tasks_tenantId_status_createdAt_idx" ON "ai_tasks"("tenantId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "ai_tasks_tenantId_agentKey_idx" ON "ai_tasks"("tenantId", "agentKey");

DO $$ BEGIN
  ALTER TABLE "ai_agents" ADD CONSTRAINT "ai_agents_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ai_tasks" ADD CONSTRAINT "ai_tasks_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
