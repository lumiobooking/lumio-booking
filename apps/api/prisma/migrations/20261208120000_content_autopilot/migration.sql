-- rt357: content autopilot — the salon's photo/video bin, and posts planned from it.
ALTER TABLE "scheduled_posts" ADD COLUMN IF NOT EXISTS "autopilot" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "scheduled_posts" ADD COLUMN IF NOT EXISTS "assetIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE IF NOT EXISTS "autopilot_assets" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "mediaType" TEXT NOT NULL,
  "posterUrl" TEXT,
  "width" INTEGER,
  "height" INTEGER,
  "durationSec" DOUBLE PRECISION,
  "phash" TEXT,
  "sharpness" DOUBLE PRECISION,
  "category" TEXT NOT NULL DEFAULT 'other',
  "subject" TEXT NOT NULL DEFAULT '',
  "quality" INTEGER,
  "flags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "faceOk" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'new',
  "reason" TEXT,
  "usedAt" TIMESTAMP(3),
  "postId" TEXT,
  "readAt" TIMESTAMP(3),
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "autopilot_assets_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "autopilot_assets_tenantId_status_createdAt_idx" ON "autopilot_assets"("tenantId", "status", "createdAt");
DO $$ BEGIN
  ALTER TABLE "autopilot_assets" ADD CONSTRAINT "autopilot_assets_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
