-- rt367: where the subject sits in an autopilot picture, how light the free space is, and the kind of shot.
ALTER TABLE "autopilot_assets" ADD COLUMN IF NOT EXISTS "framing" JSONB;
