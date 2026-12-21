import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { GiftCardsService } from './gift-cards.service';
import { IssueGiftCardDto, AdjustGiftCardDto, UpdateGiftCardDto } from './dto/gift-card.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { Caps } from '../auth/decorators/caps.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { Public } from '../auth/decorators/public.decorator';
import { RateLimit } from '../common/security/rate-limit.guard';

// Cashiers (receptionists) sell + redeem gift cards, so this rides the 'pos' cap.
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@Caps('pos')
@Controller('gift-cards')
export class GiftCardsController {
  constructor(private readonly giftCards: GiftCardsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query('status') status?: string) {
    return this.giftCards.list(user, status);
  }

  /** rt465: the client's own cards, for the till. Declared before ':id' routes. */
  @Get('for-customer/:customerId')
  forCustomer(@CurrentUser() user: AuthenticatedUser, @Param('customerId') customerId: string) {
    return this.giftCards.forCustomer(user, customerId);
  }

  /** rt546: selling gift cards online — amounts and holiday bonus. */
  @Get('sale')
  sale(@CurrentUser() user: AuthenticatedUser) {
    return this.giftCards.getSale(user);
  }

  @Patch('sale')
  setSale(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.giftCards.setSale(user, body);
  }

  @Get('lookup/:code')
  lookup(@CurrentUser() user: AuthenticatedUser, @Param('code') code: string) {
    return this.giftCards.lookup(user, code);
  }

  /** rt526: the salon's gift card finish. Declared before ':id' routes. */
  @Get('theme')
  theme(@CurrentUser() user: AuthenticatedUser) {
    return this.giftCards.theme(user);
  }

  /** rt532: the recipient's gift page address (mints it the first time). */
  @Post(':id/share')
  @HttpCode(200)
  share(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.giftCards.share(user, id);
  }

  @Patch('theme')
  setTheme(@CurrentUser() user: AuthenticatedUser, @Body() body: { theme?: string }) {
    return this.giftCards.setTheme(user, body?.theme);
  }

  @Post()
  issue(@CurrentUser() user: AuthenticatedUser, @Body() dto: IssueGiftCardDto) {
    return this.giftCards.issue(user, dto);
  }

  @Post(':id/void')
  @HttpCode(200)
  void(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.giftCards.void(user, id);
  }

  /** rt300: correct the details (code, names, contact, note, expiry). */
  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: UpdateGiftCardDto) {
    return this.giftCards.update(user, id, dto);
  }

  /** rt300: sold, used, adjusted, voided — with who and why. */
  @Get(':id/history')
  history(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.giftCards.history(user, id);
  }

  @Post(':id/adjust')
  @HttpCode(200)
  adjust(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: AdjustGiftCardDto) {
    return this.giftCards.adjust(user, id, dto);
  }
}

/** rt532 — the recipient's gift page, opened by its own token. Public, rate-limited. */
@Public()
@Controller('public/gift')
export class PublicGiftController {
  constructor(private readonly giftCards: GiftCardsService) {}

  @Get(':token')
  @RateLimit(60, 15 * 60_000)
  view(@Param('token') token: string) {
    return this.giftCards.publicGift(token);
  }
}
