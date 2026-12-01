import { BadRequestException, Body, Controller, Delete, Get, Headers, Param, Post, Query, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { UserRole } from '@prisma/client';
import { IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { BillingService } from './billing.service';
import { RateLimit } from '../common/security/rate-limit.guard';
import { verifyCaptcha } from '../common/security/turnstile';
import { CardOnFileService } from './card-on-file.service';

class SignupDto {
  @IsString() salonName!: string;
  @IsString() firstName!: string;
  @IsOptional() @IsString() lastName?: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(8) password!: string;
  @IsString() planId!: string;
  @IsIn(['month', 'year']) interval!: 'month' | 'year';
  @IsIn(['stripe', 'paypal']) provider!: 'stripe' | 'paypal';
  @IsOptional() @IsString() @MaxLength(64) timezone?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsString() @MaxLength(3000) captchaToken?: string;
}

/**
 * A chatbot plan as the Super Admin screen sends it.
 *
 * No upper bounds here on purpose: the ceiling depends on the salon's
 * currency — 1,000 is a fortune in dollars and pocket change in đồng — so it
 * is applied in the service, where the market is known. Validating it twice
 * with two different answers is how a screen comes to disagree with a bill.
 */
class ChatPlanDto {
  @IsOptional() @IsInt() @Min(0) monthlyCents?: number;
  @IsOptional() @IsInt() @Min(0) includedReplies?: number;
  @IsOptional() @IsInt() @Min(0) overageCentsPerReply?: number;
  @IsOptional() @IsBoolean() hardCap?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
}

@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService, private readonly card: CardOnFileService) {}

  // ---- the salon's card, saved in Lumio's own page ----

  /** Salon admin: the saved card (label only) and which in-page form can open. */
  @Roles(UserRole.SALON_ADMIN)
  @Get('billing/card')
  cardView(@CurrentUser() user: AuthenticatedUser) {
    return this.card.view(user);
  }

  /** Salon admin: open a card form — PayPal setup token or Stripe SetupIntent secret. */
  @Roles(UserRole.SALON_ADMIN)
  @Post('billing/card/start')
  cardStart(@CurrentUser() user: AuthenticatedUser, @Body() dto: { provider?: string }) {
    return this.card.start(user, dto?.provider ?? null);
  }

  /** Salon admin: the browser is back with the gateway's token — save the card. */
  @Roles(UserRole.SALON_ADMIN)
  @Post('billing/card/confirm')
  cardConfirm(@CurrentUser() user: AuthenticatedUser, @Body() dto: { provider?: string; setupToken?: string; setupIntentId?: string }) {
    return this.card.confirm(user, dto ?? {});
  }

  /** Salon admin: remove the saved card. */
  @Roles(UserRole.SALON_ADMIN)
  @Delete('billing/card')
  cardRemove(@CurrentUser() user: AuthenticatedUser) {
    return this.card.remove(user);
  }

  /** Public pricing page data. */
  @Public()
  @Get('public/plans')
  plans() {
    return this.billing.publicPlans();
  }

  /** Public self-serve signup → returns the provider checkout URL. */
  @RateLimit(5, 600_000)
  @Public()
  @Post('public/signup')
  async signup(@Body() dto: SignupDto, @Headers('x-forwarded-for') xff?: string) {
    // Honeypot — a filled hidden field means a bot; fake success, create nothing.
    if (dto.website && dto.website.trim()) return { ok: true };
    const ip = (xff || '').split(',')[0].trim() || undefined;
    if (!(await verifyCaptcha(dto.captchaToken, ip))) {
      throw new BadRequestException('Captcha verification failed. Please try again.');
    }
    return this.billing.signup(dto);
  }

  /** Super Admin: payment gateway connection status + webhook URLs. */
  @Roles(UserRole.SUPER_ADMIN)
  @Get('billing/config')
  gatewayStatus() {
    return this.billing.gatewayStatus();
  }

  /** Super Admin: save Stripe/PayPal keys (blank fields kept). */
  @Roles(UserRole.SUPER_ADMIN)
  @Post('billing/config')
  saveGateways(@Body() dto: Record<string, string | undefined>) {
    return this.billing.saveGateways(dto);
  }

  /** rt255 — Super Admin: default overage prices (SMS, AI Hotline minute, chatbot reply). */
  @Roles(UserRole.SUPER_ADMIN)
  @Get('billing/usage-rates')
  usageRates() {
    return this.billing.usageRatesView();
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('billing/usage-rates')
  saveUsageRates(@CurrentUser() user: AuthenticatedUser, @Body() dto: { smsCents?: unknown; smsCentsAu?: unknown; minuteCents?: unknown; chatReplyCents?: unknown; from?: unknown }) {
    return this.billing.saveUsageRates(user.userId ?? null, dto ?? {});
  }

  /** rt261 — Super Admin: every salon's fees for a month (?month=YYYY-MM), as the invoice will bill them. */
  @Roles(UserRole.SUPER_ADMIN)
  @Get('billing/admin/usage-fees')
  usageFees(@Query('month') month?: string) {
    return this.billing.usageFeesReport(month);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('billing/admin/hotline-from/:tenantId')
  async getHotlineFrom(@Param('tenantId') tenantId: string) {
    return { tenantId, from: await this.billing.hotlineBillingFrom(tenantId) };
  }

  /** rt261 — Super Admin: a salon's AI Hotline is free until a month ("YYYY-MM"; null clears). */
  @Roles(UserRole.SUPER_ADMIN)
  @Post('billing/admin/hotline-from')
  hotlineFrom(@CurrentUser() user: AuthenticatedUser, @Body() dto: { tenantId?: string; from?: string | null }) {
    return this.billing.setHotlineBillingFrom(user.userId ?? null, String(dto?.tenantId ?? ''), dto?.from ?? null);
  }

  /** Super Admin: live-test the configured gateways. */
  @Roles(UserRole.SUPER_ADMIN)
  @Get('billing/config/test')
  testGateways() {
    return this.billing.testGateways();
  }

  /** Super Admin: the chatbot price ladder for every market. */
  @Roles(UserRole.SUPER_ADMIN)
  @Get('billing/chat-tiers')
  chatTiers() {
    return this.billing.chatTiers();
  }

  /** Super Admin: one salon's chatbot plan, its usage and its margin. */
  @Roles(UserRole.SUPER_ADMIN)
  @Get('billing/chat-plan/:tenantId')
  chatPlan(@Param('tenantId') tenantId: string) {
    return this.billing.chatPlanOf(tenantId);
  }

  /** Super Admin: set it. Returns what was actually stored, not what was sent. */
  @Roles(UserRole.SUPER_ADMIN)
  @Post('billing/chat-plan/:tenantId')
  saveChatPlan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body() dto: ChatPlanDto,
  ) {
    return this.billing.saveChatPlan(tenantId, dto, user);
  }

  /** Salon admin: active plans available to upgrade to. */
  @Roles(UserRole.SALON_ADMIN)
  @Get('billing/plans')
  upgradePlans() {
    return this.billing.upgradePlans();
  }

  /** Salon admin: current subscription status + dates. */
  @Roles(UserRole.SALON_ADMIN)
  @Get('billing/status')
  status(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.subscriptionStatus(user);
  }

  /** Salon admin: itemized month-to-date bill (plan + AI Hotline + SMS + overage).
   *  Always available to the owner — never hidden by feature policy. */
  @Roles(UserRole.SALON_ADMIN)
  @Get('billing/usage-summary')
  usageSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.usageSummary(user);
  }

  /** Salon admin: the last months side by side — usage, SMS sent/failed, invoices. */
  @Roles(UserRole.SALON_ADMIN)
  @Get('billing/usage-history')
  usageHistory(@CurrentUser() user: AuthenticatedUser, @Query('months') months?: string) {
    return this.billing.usageHistory(user, months ? Number(months) : 6);
  }

  /** Salon admin: every SMS of one month and what became of it. */
  @Roles(UserRole.SALON_ADMIN)
  @Get('billing/sms-log')
  smsLog(@CurrentUser() user: AuthenticatedUser, @Query('month') month?: string) {
    return this.billing.smsLog(user, month);
  }

  /** Salon admin: subscribe to / upgrade to a plan (checkout for this salon). */
  @Roles(UserRole.SALON_ADMIN)
  @Post('billing/subscribe')
  subscribe(@CurrentUser() user: AuthenticatedUser, @Body() dto: { planId: string; interval: 'month' | 'year'; provider?: 'stripe' | 'paypal' }) {
    return this.billing.subscribeExisting(user, dto);
  }

  /** Salon admin: open the Stripe Billing Portal to manage/cancel/update card. */
  @Roles(UserRole.SALON_ADMIN)
  @Post('billing/portal')
  portal(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.billingPortal(user);
  }

  /** Stripe webhook (signature-verified against the raw body). */
  @Public()
  @Post('billing/webhook/stripe')
  async stripeWebhook(@Req() req: RawBodyRequest<Request>, @Headers('stripe-signature') sig: string) {
    if (!req.rawBody) throw new BadRequestException('Missing raw body');
    await this.billing.handleStripeWebhook(req.rawBody, sig);
    return { received: true };
  }

  /** PayPal webhook (verified via PayPal's verification endpoint). */
  @Public()
  @Post('billing/webhook/paypal')
  async paypalWebhook(@Req() req: Request, @Body() body: any) {
    await this.billing.handlePaypalWebhook(req.headers as Record<string, string | undefined>, body);
    return { received: true };
  }
}
