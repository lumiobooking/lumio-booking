-- rt486: a client's other phones and emails, kept when two profiles are merged.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "otherContacts" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE INDEX IF NOT EXISTS "customers_otherContacts_idx" ON "customers" USING GIN ("otherContacts");
