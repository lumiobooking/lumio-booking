-- rt298: a discount given on the open bill, so the guest check (and its QR) show it.
ALTER TABLE "table_checks" ADD COLUMN IF NOT EXISTS "discountCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "table_checks" ADD COLUMN IF NOT EXISTS "discountNote" TEXT;
ALTER TABLE "table_checks" ADD COLUMN IF NOT EXISTS "discountBy" TEXT;
