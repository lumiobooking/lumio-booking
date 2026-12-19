-- rt517: the design's level is chosen by the salon (the technician), not the client.
ALTER TABLE "appointment_designs" ADD COLUMN IF NOT EXISTS "levelBy" TEXT;
ALTER TABLE "appointment_designs" ADD COLUMN IF NOT EXISTS "levelAt" TIMESTAMP(3);
ALTER TABLE "appointment_designs" ADD COLUMN IF NOT EXISTS "minutesApplied" INTEGER NOT NULL DEFAULT 0;
