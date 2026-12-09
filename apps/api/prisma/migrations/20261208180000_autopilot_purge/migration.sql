-- rt362: when an autopilot bin item's files were cleared from the media host.
ALTER TABLE "autopilot_assets" ADD COLUMN IF NOT EXISTS "purgedAt" TIMESTAMP(3);
