-- rt365: what is said in an autopilot clip, for subtitles.
ALTER TABLE "autopilot_assets" ADD COLUMN IF NOT EXISTS "transcript" JSONB;
