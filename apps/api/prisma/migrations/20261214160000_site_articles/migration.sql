-- rt413: articles Lumio writes for a salon's own WordPress website.
CREATE TABLE IF NOT EXISTS "site_articles" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'planned',
  "topic" TEXT NOT NULL,
  "lang" TEXT NOT NULL DEFAULT 'en',
  "title" TEXT NOT NULL DEFAULT '',
  "slug" TEXT NOT NULL DEFAULT '',
  "metaDescription" TEXT NOT NULL DEFAULT '',
  "content" JSONB NOT NULL DEFAULT '{}',
  "writtenBy" TEXT NOT NULL DEFAULT 'template',
  "scheduledAt" TIMESTAMP(3) NOT NULL,
  "approvedAt" TIMESTAMP(3),
  "approvedBy" TEXT,
  "publishedAt" TIMESTAMP(3),
  "wpPostId" TEXT,
  "wpUrl" TEXT,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "site_articles_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "site_articles_tenantId_scheduledAt_idx" ON "site_articles"("tenantId", "scheduledAt");
CREATE INDEX IF NOT EXISTS "site_articles_tenantId_status_idx" ON "site_articles"("tenantId", "status");
DO $$ BEGIN
  ALTER TABLE "site_articles" ADD CONSTRAINT "site_articles_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
