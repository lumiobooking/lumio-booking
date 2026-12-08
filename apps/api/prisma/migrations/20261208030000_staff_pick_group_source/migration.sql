-- rt355: who picked the technician, and one source for a whole party.
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "staffPick" TEXT;

-- History: a preference left by the customer on a customer channel = the customer
-- chose; everything else (desk bookings, "any technician") = the shop placed them.
UPDATE "appointments"
SET "staffPick" = CASE
  WHEN "preferredStaffId" IS NOT NULL AND COALESCE("source", '') NOT IN ('admin', 'walkin') THEN 'customer'
  ELSE 'shop'
END
WHERE "staffPick" IS NULL;

-- History: every booking of a party carries the source of the first one booked
-- (the person who booked for the group), within the same salon only.
UPDATE "appointments" a
SET "source" = f."source"
FROM (
  SELECT DISTINCT ON ("tenantId", "groupId") "tenantId", "groupId", "source"
  FROM "appointments"
  WHERE "groupId" IS NOT NULL AND "source" IS NOT NULL
  ORDER BY "tenantId", "groupId", "createdAt" ASC, "id" ASC
) f
WHERE a."tenantId" = f."tenantId"
  AND a."groupId" = f."groupId"
  AND a."source" IS DISTINCT FROM f."source";
