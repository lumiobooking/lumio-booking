-- rt404: an AI build of an approved ad plan in the owner's own browser (helper extension).
CREATE TABLE IF NOT EXISTS "ad_runs" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'build',
  "status" TEXT NOT NULL DEFAULT 'waiting',
  "codeHash" TEXT,
  "tokenHash" TEXT,
  "sheet" JSONB NOT NULL,
  "stepKey" TEXT,
  "stepTries" INTEGER NOT NULL DEFAULT 0,
  "actions" INTEGER NOT NULL DEFAULT 0,
  "log" JSONB NOT NULL DEFAULT '[]',
  "review" JSONB,
  "note" TEXT,
  "startedBy" TEXT,
  "pairedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ad_runs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ad_runs_codeHash_key" ON "ad_runs"("codeHash");
CREATE UNIQUE INDEX IF NOT EXISTS "ad_runs_tokenHash_key" ON "ad_runs"("tokenHash");
CREATE INDEX IF NOT EXISTS "ad_runs_tenantId_planId_idx" ON "ad_runs"("tenantId", "planId");
DO $$ BEGIN
  ALTER TABLE "ad_runs" ADD CONSTRAINT "ad_runs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
