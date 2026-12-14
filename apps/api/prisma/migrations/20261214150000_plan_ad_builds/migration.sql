-- rt409: how many AI ad builds a plan includes each month (NULL = platform default).
ALTER TABLE "plans" ADD COLUMN IF NOT EXISTS "maxAdBuildsPerMonth" INTEGER;
