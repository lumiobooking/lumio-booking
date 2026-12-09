-- rt364: autopilot bin items imported from the salon's existing resources and Drive.
ALTER TABLE "autopilot_assets" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'bin';
ALTER TABLE "autopilot_assets" ADD COLUMN IF NOT EXISTS "sourceRef" TEXT;
CREATE INDEX IF NOT EXISTS "autopilot_assets_tenantId_source_sourceRef_idx" ON "autopilot_assets"("tenantId", "source", "sourceRef");
