-- rt430: Sổ tăng trưởng — one row per salon-local day of counted numbers.
CREATE TABLE IF NOT EXISTS "growth_days" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "data" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "growth_days_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "growth_days_tenantId_day_key" ON "growth_days"("tenantId", "day");
DO $$ BEGIN
  ALTER TABLE "growth_days" ADD CONSTRAINT "growth_days_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
