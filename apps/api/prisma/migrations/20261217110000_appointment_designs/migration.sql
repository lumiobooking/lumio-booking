-- rt469: design photos a client sends for an appointment.
CREATE TABLE IF NOT EXISTS "appointment_designs" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "appointmentId" TEXT NOT NULL,
  "photos" JSONB NOT NULL DEFAULT '[]',
  "level" TEXT,
  "levelName" TEXT,
  "note" TEXT,
  "priceMinCents" INTEGER,
  "priceMaxCents" INTEGER,
  "extraMinutes" INTEGER NOT NULL DEFAULT 0,
  "uploads" INTEGER NOT NULL DEFAULT 0,
  "seenAt" TIMESTAMP(3),
  "seenBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "appointment_designs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "appointment_designs_appointmentId_key" ON "appointment_designs"("appointmentId");
CREATE INDEX IF NOT EXISTS "appointment_designs_tenantId_createdAt_idx" ON "appointment_designs"("tenantId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "appointment_designs" ADD CONSTRAINT "appointment_designs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "appointment_designs" ADD CONSTRAINT "appointment_designs_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
