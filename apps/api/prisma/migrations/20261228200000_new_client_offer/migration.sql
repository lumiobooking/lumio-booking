-- rt729: which new-client offer a visit was given, and what it took off ("soon:1000").
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "newOffer" TEXT;
