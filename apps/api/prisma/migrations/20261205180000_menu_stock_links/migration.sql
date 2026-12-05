-- rt305: a dish uses supplies (1 bottle of beer); paid bills take them out of stock.
ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "stockLinks" JSONB NOT NULL DEFAULT '[]';
-- What a stock movement belongs to ("order:<id>"), so a voided bill puts it back once.
ALTER TABLE "supply_movements" ADD COLUMN IF NOT EXISTS "ref" TEXT;
CREATE INDEX IF NOT EXISTS "supply_movements_tenantId_ref_idx" ON "supply_movements"("tenantId", "ref");
