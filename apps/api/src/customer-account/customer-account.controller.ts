import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';
import { CustomerAccountService } from './customer-account.service';

/**
 * rt432 — the salon client's account. Public routes: the client proves who
 * they are with a code sent to the phone or email they booked with, then
 * carries a signed session in the `x-lumio-customer` header. The salon comes
 * from the address and must match the session.
 */
@Public()
@Controller('public/account')
export class CustomerAccountController {
  constructor(private readonly svc: CustomerAccountService) {}

  @Post(':slug/code')
  @RateLimit(8, 15 * 60_000)
  code(@Param('slug') slug: string, @Body() body: { contact?: string }) {
    return this.svc.sendCode(slug, body?.contact);
  }

  @Post(':slug/verify')
  @RateLimit(15, 15 * 60_000)
  verify(@Param('slug') slug: string, @Body() body: { contact?: string; code?: string }) {
    return this.svc.verify(slug, body?.contact, body?.code);
  }

  @Get(':slug/me')
  @RateLimit(60, 60_000)
  me(@Param('slug') slug: string, @Headers('x-lumio-customer') token: string) {
    return this.svc.me(slug, token);
  }

  /** Bán thêm: "clients who book X often add Y" — counts only, no client data. */
  @Get(':slug/upsell')
  @RateLimit(60, 60_000)
  upsell(@Param('slug') slug: string) {
    return this.svc.upsell(slug);
  }

  @Post(':slug/gift-card')
  @RateLimit(20, 15 * 60_000)
  giftCard(@Param('slug') slug: string, @Headers('x-lumio-customer') token: string, @Body() body: { code?: string }) {
    return this.svc.cardBalance(slug, token, body?.code);
  }
}
