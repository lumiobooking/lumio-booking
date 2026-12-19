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

  @Get('lookup/:code')
  lookup(@CurrentUser() user: AuthenticatedUser, @Param('code') code: string) {
    return this.giftCards.lookup(user, code);
  }

  /** rt526: the salon's gift card finish. Declared before ':id' routes. */
  @Get('theme')
  theme(@CurrentUser() user: AuthenticatedUser) {
    return this.giftCards.theme(user);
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
