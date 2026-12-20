-- rt532: the giver's message on a gift card, and the private link the recipient opens.
ALTER TABLE "gift_cards" ADD COLUMN IF NOT EXISTS "giftMessage" TEXT;
ALTER TABLE "gift_cards" ADD COLUMN IF NOT EXISTS "shareToken" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "gift_cards_shareToken_key" ON "gift_cards"("shareToken");
