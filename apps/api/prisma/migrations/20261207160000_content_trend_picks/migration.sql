-- rt344: trending samples the client picks through the plan link.
CREATE TABLE IF NOT EXISTS "content_trend_picks" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "trendId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL DEFAULT '',
    "thumbUrl" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "byName" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'picked',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "content_trend_picks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "content_trend_picks_tenantId_trendId_key" ON "content_trend_picks"("tenantId", "trendId");
CREATE INDEX IF NOT EXISTS "content_trend_picks_tenantId_status_createdAt_idx" ON "content_trend_picks"("tenantId", "status", "createdAt");
DO $$ BEGIN
  ALTER TABLE "content_trend_picks" ADD CONSTRAINT "content_trend_picks_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
