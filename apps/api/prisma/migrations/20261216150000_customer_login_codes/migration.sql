-- rt432: sign-in codes for a salon client's account.
CREATE TABLE IF NOT EXISTS "customer_login_codes" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_login_codes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "customer_login_codes_tenantId_customerId_createdAt_idx" ON "customer_login_codes"("tenantId", "customerId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "customer_login_codes" ADD CONSTRAINT "customer_login_codes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "customer_login_codes" ADD CONSTRAINT "customer_login_codes_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
