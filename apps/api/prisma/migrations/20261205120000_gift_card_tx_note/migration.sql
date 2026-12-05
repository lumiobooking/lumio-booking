-- rt300: the reason given for a gift card balance change, shown in the card history.
ALTER TABLE "gift_card_transactions" ADD COLUMN IF NOT EXISTS "note" TEXT;
