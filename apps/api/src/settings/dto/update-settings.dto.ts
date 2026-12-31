import {
  IsArray,
  IsBoolean,
  IsHexColor,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Matches,
  Min,
} from 'class-validator';

export class UpdateCompanyDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(120) contactEmail?: string;
  @IsOptional() @IsString() @MaxLength(40) contactPhone?: string;
  @IsOptional() @IsString() @MaxLength(60) timezone?: string;
  @IsOptional() @IsString() @MaxLength(255) address?: string;
  @IsOptional() @IsString() @MaxLength(255) website?: string;
  /** ISO 3166-1 alpha-2 country code, or '' to go back to guessing by timezone. */
  @IsOptional() @IsString() @MaxLength(2) country?: string;
}

/**
 * Booking rules. businessHours/daysOff use loose array validation (this is a
 * SALON_ADMIN-only endpoint and the service re-shapes/merges defensively).
 */
export class UpdateBookingRulesDto {
  @IsOptional() @IsInt() @Min(5) @Max(120) slotStepMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(168) minLeadHours?: number;
  @IsOptional() @IsInt() @Min(1) @Max(365) maxAdvanceDays?: number;
  @IsOptional() @IsBoolean() allowCustomerChooseStaff?: boolean;
  @IsOptional() @IsBoolean() showPricesOnBooking?: boolean;
  @IsOptional() @IsBoolean() requirePhoneOnline?: boolean;
  @IsOptional() @IsBoolean() requirePhoneDesk?: boolean;
  @IsOptional() @IsBoolean() askPhoneDesk?: boolean;
  @IsOptional() @IsIn(['none', 'auto']) assignmentMode?: 'none' | 'auto';
  @IsOptional() @IsString() @MaxLength(3) currency?: string;
  // These four are part of BookingRules and are sent by the settings screen on
  // every save, but were never declared here. The endpoint validates with
  // forbidNonWhitelisted, so "Save rules" answered
  //   property currencySymbol should not exist, property symbolPosition ...
  // and saved NOTHING. It had been that way since before the market work; the
  // button simply had no reason to be pressed until a new setting was added to
  // that panel. A missing line in a DTO is a whole screen that does not work.
  @IsOptional() @IsString() @MaxLength(8) currencySymbol?: string;
  @IsOptional() @IsIn(['before', 'after']) symbolPosition?: 'before' | 'after';
  // 0 for VND, 2 for USD. Capped rather than free so a typo cannot turn every
  // price on the site into nonsense.
  @IsOptional() @IsInt() @Min(0) @Max(4) priceDecimals?: number;
  @IsOptional() @IsIn(['online', 'onsite']) defaultPaymentMethod?: 'online' | 'onsite';
  @IsOptional() @IsBoolean() onlinePaymentEnabled?: boolean;
  @IsOptional() @IsBoolean() payLaterEnabled?: boolean;
  @IsOptional() @IsArray() businessHours?: unknown[];
  @IsOptional() @IsArray() @IsString({ each: true }) daysOff?: string[];
  @IsOptional() @IsIn(['strict', 'flexible']) groupPolicy?: 'strict' | 'flexible';
  @IsOptional() @IsBoolean() staffMustAccept?: boolean;
  // Customer bookings confirmed on the spot (on by default) — BookingRules.autoConfirm.
  @IsOptional() @IsBoolean() autoConfirm?: boolean;
  @IsOptional() @IsIn(['hours', 'soonest', 'off']) soonestBar?: 'hours' | 'soonest' | 'off';
  // rt272 Hiển thị giờ thông minh (BookingRules.smartSlots).
  @IsOptional() @IsIn(['off', 'auto', 'always']) smartSlots?: 'off' | 'auto' | 'always';
  @IsOptional() @IsInt() @Min(3) @Max(12) smartSlotsPerDay?: number;
  // rt282 booking-page popup (BookingRules.proofPopup).
  @IsOptional() @IsBoolean() proofPopup?: boolean;
  // Customer self-service rescheduling from Messenger and the AI hotline.
  //
  // Declared here the same day the fields were added to BookingRules, because
  // the comment above is about exactly this mistake: a field in BookingRules
  // and not in the DTO does not get ignored, it makes the whole "Save rules"
  // button fail with "property … should not exist".
  @IsOptional() @IsBoolean() selfRescheduleEnabled?: boolean;
  // Capped at a week. Hours are a policy the salon picks, but a four-digit
  // typo would silently switch self-service off for every customer.
  @IsOptional() @IsInt() @Min(0) @Max(168) selfRescheduleNoticeHours?: number;
  @IsOptional() @IsInt() @Min(0) @Max(10) selfRescheduleMaxMoves?: number;
  // Cancelling has its own pair — see BookingRules. Same cap, same reason: a
  // four-digit typo in the notice hours would switch self-service off for
  // every customer without saying so.
  @IsOptional() @IsBoolean() selfCancelEnabled?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(168) selfCancelNoticeHours?: number;
  /** Minutes kept free between a technician's appointments (0–60). */
  @IsOptional() @IsInt() @Min(0) @Max(60) bufferMinutes?: number;
}

export class UpdateBrandingDto {
  @IsOptional() @IsHexColor() accentColor?: string;
  @IsOptional() @IsString() @MaxLength(900000) logoUrl?: string;
  @IsOptional() @IsString() @MaxLength(20) seasonalTheme?: string;
  @IsOptional() @IsString() @MaxLength(120) seasonBanner?: string;
  @IsOptional() @IsString() @MaxLength(40) seasonPickedAt?: string;
  @IsOptional() @IsInt() @Min(50) @Max(200) logoScale?: number;
  @IsOptional() @IsString() @MaxLength(2_000_000) welcomeImageUrl?: string;
  @IsOptional() @IsString() @MaxLength(2000) priceListImageUrl?: string;
  @IsOptional() @IsString() @MaxLength(2000) storefrontImageUrl?: string;
  // Rating badge on the booking page: 'auto' = live from in-app reviews,
  // 'manual' = the salon types in their own (e.g. Google) rating, 'off' = hidden.
  @IsOptional() @IsIn(['auto', 'manual', 'off']) ratingMode?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(5) ratingValue?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1000000) ratingCount?: number;
  // Empty-cart template of the booking page (a short key) and the salon's own words for it.
  @IsOptional() @IsString() @MaxLength(40) @Matches(/^[a-z0-9-]+$/) cartArt?: string;
  @IsOptional() @IsString() @MaxLength(80) cartTitle?: string;
  @IsOptional() @IsString() @MaxLength(140) cartHint?: string;
  /** What the check-in kiosk's side panel offers to scan. */
  @IsOptional() @IsIn(['checkin', 'review', 'both']) checkinQr?: string;
  /** Booking-page buttons: '' = the accent colour / automatic text. */
  @IsOptional() @IsString() @Matches(/^(#[0-9a-fA-F]{6})?$/) buttonColor?: string;
  @IsOptional() @IsString() @Matches(/^(#[0-9a-fA-F]{6})?$/) buttonTextColor?: string;
  @IsOptional() @IsIn(['brand', 'salon', 'outline', 'off']) socialStyle?: string;
}

/**
 * Payment configuration. `gateways` is a loose object (validated/merged in the
 * service) so adding a new gateway never requires a DTO change.
 */
export class UpdateNotificationsDto {
  @IsOptional() @IsIn(['auto', 'off', 'smtp', 'brevo', 'gmail']) mailService?: 'auto' | 'off' | 'smtp' | 'brevo' | 'gmail';
  @IsOptional() @IsString() @MaxLength(160) replyTo?: string;
  @IsOptional() @IsString() @MaxLength(120) senderName?: string;
  @IsOptional() @IsString() @MaxLength(160) senderEmail?: string;
  @IsOptional() @IsString() @MaxLength(160) adminEmail?: string;
  @IsOptional() @IsString() @MaxLength(40) adminPhone?: string;
  @IsOptional() @IsBoolean() emailCustomerOnBooking?: boolean;
  @IsOptional() @IsBoolean() emailAdminOnBooking?: boolean;
  @IsOptional() @IsBoolean() smsCustomerOnBooking?: boolean;
  @IsOptional() @IsBoolean() smsAdminOnBooking?: boolean;
  /** The view / change / cancel link in confirmations and reminders (default off). */
  @IsOptional() @IsBoolean() manageLink?: boolean;
  @IsOptional() @IsString() @MaxLength(200) emailSubjectCustomer?: string;
  @IsOptional() @IsString() @MaxLength(2000) emailIntroCustomer?: string;
  @IsOptional() @IsString() @MaxLength(200) emailSubjectAdmin?: string;
  @IsOptional() @IsString() @MaxLength(2000) emailIntroAdmin?: string;
  @IsOptional() @IsString() @MaxLength(2000) emailFooter?: string;
  @IsOptional() @IsString() @MaxLength(320) smsCustomer?: string;
  @IsOptional() @IsString() @MaxLength(320) smsAdmin?: string;
  @IsOptional() @IsObject() smtp?: Record<string, unknown>;
  @IsOptional() @IsObject() brevo?: Record<string, unknown>;
  @IsOptional() @IsObject() gmail?: Record<string, unknown>;
  @IsOptional() @IsObject() twilio?: Record<string, unknown>;
  // eSMS.vn keys for a Vietnamese salon. Same shape as twilio above: the
  // service merges it and masks the secret on the way back out.
  @IsOptional() @IsObject() esms?: Record<string, unknown>;
}

export class UpdatePaymentsDto {
  @IsOptional() @IsString() @MaxLength(3) currency?: string;
  @IsOptional() @IsString() @MaxLength(6) currencySymbol?: string;
  @IsOptional() @IsIn(['before', 'after']) symbolPosition?: 'before' | 'after';
  @IsOptional() @IsInt() @Min(0) @Max(3) priceDecimals?: number;
  @IsOptional() @IsIn(['online', 'onsite']) defaultPaymentMethod?: 'online' | 'onsite';
  @IsOptional() @IsBoolean() onSiteEnabled?: boolean;
  @IsOptional() @IsObject() gateways?: Record<string, unknown>;
}
