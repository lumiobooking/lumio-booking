-- rt361: the autopilot's designed version of a post, drawn in the browser.
ALTER TABLE "scheduled_posts" ADD COLUMN IF NOT EXISTS "designState" TEXT;
ALTER TABLE "scheduled_posts" ADD COLUMN IF NOT EXISTS "designSpec" JSONB;
