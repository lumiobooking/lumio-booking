import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaymentMethod } from '@prisma/client';

/** Issue (sell) a gift card. The sale is recorded as revenue unless recordSale=false. */
export class IssueGiftCardDto {
  @IsInt() @Min(1) @Max(100_000_00) amountCents!: number; // up to $100k

  // Optional custom code (e.g. a pre-printed plastic card number). If omitted,
  // the system generates a unique code.
  @IsOptional() @IsString() @MaxLength(40) code?: string;

  // How the buyer paid for the card (drives the revenue mirror provider).
  @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;

  // Count this sale as revenue (default true). Set false to just register a card
  // without recording money in (e.g. a comp / promo card).
  @IsOptional() @IsBoolean() recordSale?: boolean;
  /** rt753: add the gift card programme's extra on top of what is paid. */
  @IsOptional() @IsBoolean() withBonus?: boolean;

  @IsOptional() @IsString() @MaxLength(120) purchaserName?: string;
  @IsOptional() @IsString() @MaxLength(120) recipientName?: string;
  @IsOptional() @IsString() @MaxLength(160) recipientContact?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
  /** rt532: what the giver writes to the recipient. */
  @IsOptional() @IsString() @MaxLength(300) giftMessage?: string;
  @IsOptional() @IsDateString() expiresAt?: string;
}

/** Manual balance adjustment (top-up or correction) by the salon. */
export class AdjustGiftCardDto {
  @IsInt() amountCents!: number; // + to add, - to subtract
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
}

/** rt300: correct a card's details. Empty string / null clears a field; the code must stay unique in the salon. */
export class UpdateGiftCardDto {
  @IsOptional() @IsString() @MaxLength(40) code?: string;
  @IsOptional() @IsString() @MaxLength(120) purchaserName?: string | null;
  @IsOptional() @IsString() @MaxLength(120) recipientName?: string | null;
  @IsOptional() @IsString() @MaxLength(160) recipientContact?: string | null;
  @IsOptional() @IsString() @MaxLength(300) note?: string | null;
  @IsOptional() @IsString() @MaxLength(300) giftMessage?: string | null;
  /** YYYY-MM-DD, or '' for "never expires". */
  @IsOptional() @IsString() @MaxLength(30) expiresAt?: string | null;
}
