import { Controller, Get, Headers, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common';
import { Request } from 'express';
import { UserRole } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SkipRateLimit } from '../common/security/rate-limit.guard';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { HelcimPartnerService } from './helcim-partner.service';

/** rt259 — sign up for Helcim through Lumio; the account connects itself on approval. */
@Controller('payments-hub/helcim')
export class HelcimPartnerController {
  constructor(private readonly partner: HelcimPartnerService) {}

  @Roles(UserRole.SALON_ADMIN)
  @Get('signup')
  status(@CurrentUser() user: AuthenticatedUser) {
    return this.partner.status(user);
  }

  /** The salon's own signup link (owner only). */
  @Roles(UserRole.SALON_ADMIN)
  @Post('signup-link')
  @HttpCode(200)
  link(@CurrentUser() user: AuthenticatedUser) {
    return this.partner.signupLinkFor(user);
  }

  /** Helcim → Lumio. Signed; no login. URL to give Helcim: <API>/api/payments-hub/helcim/webhook */
  @Public()
  @SkipRateLimit()
  @Post('webhook')
  @HttpCode(200)
  webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('webhook-id') id?: string,
    @Headers('webhook-timestamp') timestamp?: string,
    @Headers('webhook-signature') signature?: string,
  ) {
    return this.partner.webhook({ id, timestamp, signature }, req.rawBody);
  }
}
