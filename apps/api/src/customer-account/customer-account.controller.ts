import { Body, Controller, Get, Headers, Param, Patch, Post } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Caps } from '../auth/decorators/caps.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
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

  /** rt444 — the signed-in client's own details, to fill the booking form. */
  @Get(':slug/profile')
  @RateLimit(60, 60_000)
  profile(@Param('slug') slug: string, @Headers('x-lumio-customer') token: string) {
    return this.svc.profile(slug, token);
  }

  /** Bán thêm: "clients who book X often add Y" — counts only, no client data. */
  @Get(':slug/upsell')
  @RateLimit(60, 60_000)
  upsell(@Param('slug') slug: string) {
    return this.svc.upsell(slug);
  }

  /** rt462: the one-time link that signs in the icon on the client's home screen. */
  @Get(':slug/app-link')
  @RateLimit(20, 15 * 60_000)
  appLink(@Param('slug') slug: string, @Headers('x-lumio-customer') token: string) {
    return this.svc.appLink(slug, token);
  }

  @Post(':slug/app')
  @RateLimit(20, 15 * 60_000)
  appStart(@Param('slug') slug: string, @Body() body: { h?: string }) {
    return this.svc.appStart(slug, body?.h);
  }

  /** rt728: the signed-in client says they live or work nearby. */
  @Post(':slug/neighbor')
  @RateLimit(20, 15 * 60_000)
  neighbor(@Param('slug') slug: string, @Headers('x-lumio-customer') token: string, @Body() body: { zip?: string }) {
    return this.svc.joinNeighbor(slug, token, body?.zip);
  }

  @Post(':slug/gift-card')
  @RateLimit(20, 15 * 60_000)
  giftCard(@Param('slug') slug: string, @Headers('x-lumio-customer') token: string, @Body() body: { code?: string }) {
    return this.svc.cardBalance(slug, token, body?.code);
  }
}

/** rt436 — the owner's control over "bán thêm" (salon admin, or Lumio support inside the salon). */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@Controller('upsell')
export class UpsellAdminController {
  constructor(private readonly svc: CustomerAccountService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.upsellAdmin(user); }

  @Patch()
  save(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) { return this.svc.saveUpsell(user, body); }
}

/** rt462 — the QR that puts the salon on the client's phone, and how many have it. */
@Roles(UserRole.SALON_ADMIN, UserRole.SUPER_ADMIN)
@Controller('client-app')
export class ClientAppAdminController {
  constructor(private readonly svc: CustomerAccountService) {}

  @Get()
  view(@CurrentUser() user: AuthenticatedUser) { return this.svc.appAdmin(user); }
}

/** rt464 — the salon's view of one client's wallet (points, gift cards, offers, invites, app). */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF, UserRole.SUPER_ADMIN)
@Caps('customers')
@Controller('customer-wallet')
export class CustomerWalletAdminController {
  constructor(private readonly svc: CustomerAccountService) {}

  @Get(':id')
  view(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.adminWallet(user, id); }

  /** rt465: tell the card's recipient they have it (SMS or email, the salon's usual sender). */
  @Post('gift-card/:code/notify')
  @RateLimit(30, 15 * 60_000)
  notify(@CurrentUser() user: AuthenticatedUser, @Param('code') code: string) { return this.svc.notifyGiftCard(user, code); }
}
