-- rt363: Khoa's ad plans (Meta Marketing API, paused until the owner starts them).
CREATE TABLE IF NOT EXISTS "ad_plans" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "input" JSONB NOT NULL,
  "calls" JSONB,
  "metaCampaignId" TEXT,
  "metaAdsetId" TEXT,
  "metaAdId" TEXT,
  "lastError" TEXT,
  "approvedBy" TEXT,
  "approvedAt" TIMESTAMP(3),
  "launchedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ad_plans_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ad_plans_tenantId_status_idx" ON "ad_plans"("tenantId", "status");
DO $$ BEGIN
  ALTER TABLE "ad_plans" ADD CONSTRAINT "ad_plans_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
