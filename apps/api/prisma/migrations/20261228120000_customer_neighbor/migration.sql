-- rt728: a client who lives or works near the salon and joined as a neighbour ("khách hàng xóm").
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "neighborAt" TIMESTAMP(3);
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "neighborZip" TEXT;
