-- rt340: AI Video music library + per-salon memory bookkeeping.
ALTER TABLE "av_projects" ADD COLUMN IF NOT EXISTS "learnedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "av_library" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "mime" TEXT NOT NULL DEFAULT '',
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "moods" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "industries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "bpm" INTEGER,
    "licenseSource" TEXT NOT NULL DEFAULT '',
    "licenseType" TEXT NOT NULL DEFAULT '',
    "licenseUrl" TEXT NOT NULL DEFAULT '',
    "licenseNote" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "av_library_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "av_library_tenantId_kind_active_idx" ON "av_library"("tenantId", "kind", "active");
DO $$ BEGIN
  ALTER TABLE "av_library" ADD CONSTRAINT "av_library_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
