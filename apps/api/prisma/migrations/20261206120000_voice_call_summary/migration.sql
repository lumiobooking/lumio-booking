-- rt310: three lines for the owner after an AI call.
ALTER TABLE "voice_calls" ADD COLUMN IF NOT EXISTS "summary" TEXT;
