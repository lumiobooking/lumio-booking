-- rt360: Lumio's spot check of autopilot posts.
ALTER TABLE "scheduled_posts" ADD COLUMN IF NOT EXISTS "qaState" TEXT;
ALTER TABLE "scheduled_posts" ADD COLUMN IF NOT EXISTS "qaNote" TEXT;
ALTER TABLE "scheduled_posts" ADD COLUMN IF NOT EXISTS "qaBy" TEXT;
ALTER TABLE "scheduled_posts" ADD COLUMN IF NOT EXISTS "qaAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "scheduled_posts_qaState_scheduledAt_idx" ON "scheduled_posts"("qaState", "scheduledAt");
