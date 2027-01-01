-- rt755: rolling something out to every shop: who looks after it, the owner's confirmed contact, and the ledger.
CREATE TABLE IF NOT EXISTS "rollout_shops" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "assigneeId" TEXT,
  "phone" TEXT,
  "email" TEXT,
  "contactBy" TEXT NOT NULL DEFAULT 'system',
  "contactAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "askPhone" TEXT,
  "askEmail" TEXT,
  "askBy" TEXT,
  "askAt" TIMESTAMP(3),
  "off" BOOLEAN NOT NULL DEFAULT false,
  "codeHash" TEXT,
  "codeRev" TEXT,
  "codeVia" TEXT,
  "codeExpires" TIMESTAMP(3),
  "codeTries" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "rollout_shops_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "rollout_shops_tenantId_key" ON "rollout_shops"("tenantId");
CREATE UNIQUE INDEX IF NOT EXISTS "rollout_shops_code_key" ON "rollout_shops"("code");
CREATE INDEX IF NOT EXISTS "rollout_shops_assigneeId_idx" ON "rollout_shops"("assigneeId");
DO $$ BEGIN
  ALTER TABLE "rollout_shops" ADD CONSTRAINT "rollout_shops_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "rollout_events" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "result" TEXT,
  "media" TEXT,
  "programs" TEXT,
  "note" TEXT,
  "dueOn" TEXT,
  "refId" TEXT,
  "data" JSONB NOT NULL DEFAULT '{}',
  "userId" TEXT,
  "byName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "rollout_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "rollout_events_tenantId_createdAt_idx" ON "rollout_events"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "rollout_events_createdAt_idx" ON "rollout_events"("createdAt");
DO $$ BEGIN
  ALTER TABLE "rollout_events" ADD CONSTRAINT "rollout_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
