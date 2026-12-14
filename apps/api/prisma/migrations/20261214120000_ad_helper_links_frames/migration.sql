-- rt406: a computer linked to a salon for the Lumio ads helper, and pictures of a run.
CREATE TABLE IF NOT EXISTS "ad_helper_links" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "label" TEXT NOT NULL DEFAULT '',
  "createdBy" TEXT,
  "lastSeenAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ad_helper_links_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ad_helper_links_tokenHash_key" ON "ad_helper_links"("tokenHash");
CREATE INDEX IF NOT EXISTS "ad_helper_links_tenantId_idx" ON "ad_helper_links"("tenantId");
DO $$ BEGIN
  ALTER TABLE "ad_helper_links" ADD CONSTRAINT "ad_helper_links_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ad_run_frames" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "n" INTEGER NOT NULL,
  "step" TEXT NOT NULL DEFAULT '',
  "note" TEXT NOT NULL DEFAULT '',
  "jpeg" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ad_run_frames_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ad_run_frames_runId_n_key" ON "ad_run_frames"("runId", "n");
CREATE INDEX IF NOT EXISTS "ad_run_frames_tenantId_runId_idx" ON "ad_run_frames"("tenantId", "runId");
CREATE INDEX IF NOT EXISTS "ad_run_frames_createdAt_idx" ON "ad_run_frames"("createdAt");
DO $$ BEGIN
  ALTER TABLE "ad_run_frames" ADD CONSTRAINT "ad_run_frames_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
