import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { Caps } from '../auth/decorators/caps.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { CashShiftsService } from './cash-shifts.service';
import { RateLimit } from '../common/security/rate-limit.guard';
import { CloseShiftDto, OpenShiftDto, ShiftMovementDto, UpdateOpeningDto, UpdateShiftMovementDto } from './dto/cash-shift.dto';

/**
 * /pos/shifts — the cashier shift the till is running.
 *
 * Whoever may ring up a sale may open, top up and close the drawer they are
 * standing at (the `pos` capability). The history of past shifts is money
 * reporting, so it sits behind `reports` like the sales report does.
 */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@Caps('pos')
@Controller('pos/shifts')
export class CashShiftsController {
  constructor(private readonly shifts: CashShiftsService) {}

  @Get('current')
  current(@CurrentUser() user: AuthenticatedUser) {
    return this.shifts.current(user);
  }

  /** Thu & Chi categories for the drawer picker — whoever runs the till. */
  @Get('categories')
  categories(@CurrentUser() user: AuthenticatedUser) {
    return this.shifts.drawerCategories(user);
  }

  @Post('open')
  open(@CurrentUser() user: AuthenticatedUser, @Body() dto: OpenShiftDto) {
    return this.shifts.open(user, dto);
  }

  @Post('current/movements')
  addMovement(@CurrentUser() user: AuthenticatedUser, @Body() dto: ShiftMovementDto) {
    return this.shifts.addMovement(user, dto);
  }

  /** rt303: fix a mistyped opening float while the shift is open (owner/manager PIN). */
  @Patch('current/opening')
  @RateLimit(10, 60_000)
  updateOpening(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateOpeningDto) {
    return this.shifts.updateOpening(user, dto);
  }

  /** rt300: fix a drawer in/out while the shift is open (audited old → new). */
  @Patch('current/movements/:id')
  updateMovement(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: UpdateShiftMovementDto) {
    return this.shifts.updateMovement(user, id, dto);
  }

  @Delete('current/movements/:id')
  removeMovement(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.shifts.removeMovement(user, id);
  }

  @Post('current/close')
  // A wrong witness PIN can be retried, not brute-forced.
  @RateLimit(10, 60_000)
  close(@CurrentUser() user: AuthenticatedUser, @Body() dto: CloseShiftDto) {
    return this.shifts.close(user, dto);
  }

  @Caps('reports')
  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.shifts.list(user, from, to);
  }

  // Not behind `reports`: the cashier who just closed reads (and prints) the
  // sheet they signed. The id is unguessable and tenant-checked in the service.
  @Get(':id')
  detail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.shifts.detail(user, id);
  }
}
