-- rt318: the newest draft an owner's instruction stopped (shown on the owner's own instruction list).
ALTER TABLE "ai_instructions" ADD COLUMN IF NOT EXISTS "lastBlockedAt" TIMESTAMP(3);
ALTER TABLE "ai_instructions" ADD COLUMN IF NOT EXISTS "lastBlockedDraft" TEXT;
