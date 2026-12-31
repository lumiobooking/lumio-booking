import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  HttpCode,
  UseInterceptors,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { BookingsService } from './bookings.service';
import { CreateBookingDto, MyRebookDto } from './dto/create-booking.dto';
import { ListBookingsDto } from './dto/list-bookings.dto';
import { AssignBookingDto } from './dto/assign-booking.dto';
import { RescheduleBookingDto } from './dto/reschedule-booking.dto';
import { MoveBookingDto } from './dto/move-booking.dto';
import { AssignTableDto } from './dto/assign-table.dto';
import { RejectBookingDto } from './dto/reject-booking.dto';
import { SetStatusDto } from './dto/set-status.dto';
import { LineStaffDto } from './dto/line-staff.dto';
import { EditLinesDto } from './dto/edit-lines.dto';
import { BookingNotesDto } from './dto/booking-notes.dto';
import { NoShowPolicyDto } from './dto/no-show-policy.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { Caps } from '../auth/decorators/caps.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ContactPrivacyInterceptor } from '../common/contact-privacy.interceptor';

/** The desk corrects who a booking is for. */
class BookingContactDto {
  @IsString() @MaxLength(80) firstName!: string;
  @IsOptional() @IsString() @MaxLength(80) lastName?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(10) birthDate?: string;
}

/** Who the booking is for: a customer on file (customerId), or a new one by name + phone / email. */
class BookingCustomerDto {
  @IsOptional() @IsString() @MaxLength(64) customerId?: string;
  @IsOptional() @IsString() @MaxLength(80) firstName?: string;
  @IsOptional() @IsString() @MaxLength(80) lastName?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
}

class AskDeskDto {
  @IsOptional() @IsString() @MaxLength(200) message?: string;
}

/**
 * Bookings. Roles are applied PER METHOD (method-level @Roles overrides any
 * class-level metadata): Salon Admin manages bookings; Staff act on their own
 * assigned bookings (accept/reject + their queue).
 */
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  // Gia hạn (./extension-price): the salon's policy, and the price of N more minutes on one visit.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Get('extension-pricing')
  getExtensionPolicy(@CurrentUser() user: AuthenticatedUser) {
    return this.bookings.getExtensionPolicy(user);
  }

  @Roles(UserRole.SALON_ADMIN)
  @Post('extension-pricing')
  @HttpCode(200)
  setExtensionPolicy(@CurrentUser() user: AuthenticatedUser, @Body() dto: Record<string, unknown>) {
    return this.bookings.setExtensionPolicy(user, dto);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Get(':id/extension-quote')
  extensionQuote(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Query('minutes') minutes?: string) {
    return this.bookings.extensionQuote(user, id, Number(minutes));
  }

  // ---- Staff: their own work queue + accept/reject -----------------------

  // GET /api/bookings/my -> bookings assigned to the signed-in staff member.
  @UseInterceptors(ContactPrivacyInterceptor)
  @Roles(UserRole.STAFF)
  @Get('my')
  myBookings(@CurrentUser() user: AuthenticatedUser, @Query() filters: ListBookingsDto) {
    return this.bookings.listMyAssignments(user, filters);
  }

  // Her own open times and "Hẹn lần sau" from the chair. Declared before ':id'.
  @Roles(UserRole.STAFF)
  @Get('my-open-times')
  myOpenTimes(@CurrentUser() user: AuthenticatedUser, @Query('date') date: string, @Query('minutes') minutes?: string) {
    const m = minutes ? parseInt(minutes, 10) : undefined;
    return this.bookings.myOpenTimes(user, { date, minutes: m !== undefined && Number.isFinite(m) ? m : undefined });
  }

  @UseInterceptors(ContactPrivacyInterceptor)
  // "Nhờ quầy liên hệ khách" — her own booking only. Declared before ':id' routes.
  @Roles(UserRole.STAFF)
  @Post(':id/ask-desk')
  @HttpCode(200)
  askDesk(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: AskDeskDto) {
    return this.bookings.askDeskToContact(user, id, dto.message);
  }

  @Roles(UserRole.STAFF)
  @Post('my-rebook')
  myRebook(@CurrentUser() user: AuthenticatedUser, @Body() dto: MyRebookDto) {
    return this.bookings.myRebook(user, dto);
  }

  // GET /api/bookings/:id/client-card -> what the technician should know
  // about this client before they sit down. Hers only; the desk sees any.
  @UseInterceptors(ContactPrivacyInterceptor)
  @Roles(UserRole.STAFF, UserRole.SALON_ADMIN)
  @Get(':id/client-card')
  clientCard(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.clientCard(user, id);
  }

  @Roles(UserRole.STAFF)
  @Post(':id/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.accept(user, id);
  }

  @Roles(UserRole.STAFF)
  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RejectBookingDto,
  ) {
    return this.bookings.reject(user, id, dto.reason);
  }

  // ---- Salon Admin: management ------------------------------------------

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() filters: ListBookingsDto) {
    return this.bookings.list(user, filters);
  }

  // SUPER_ADMIN reads too: the agency runs the salons it hosts, and support work
  // (and the POS checkout screen) dies with a silent 403 without it. Read-only —
  // every write below stays salon-scoped.
  // Open start times on one day, for the till's "book the next visit" sheet.
  // Declared before ':id' so the word is not read as a booking id.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Get('open-times')
  openTimes(
    @CurrentUser() user: AuthenticatedUser,
    @Query('date') date: string,
    @Query('staffId') staffId?: string,
    @Query('minutes') minutes?: string,
  ) {
    const m = minutes ? parseInt(minutes, 10) : undefined;
    return this.bookings.openTimesAtDesk(user, { date, staffId: staffId || undefined, minutes: m !== undefined && Number.isFinite(m) ? m : undefined });
  }

  // No-show policy (bookings/no-show-policy.ts). Declared before ':id'.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Get('no-show-policy')
  noShowPolicy(@CurrentUser() user: AuthenticatedUser) {
    return this.bookings.getNoShowPolicy(user);
  }

  @Roles(UserRole.SALON_ADMIN)
  @Patch('no-show-policy')
  updateNoShowPolicy(@CurrentUser() user: AuthenticatedUser, @Body() dto: NoShowPolicyDto) {
    return this.bookings.updateNoShowPolicy(user, dto);
  }

  // The desk, while booking: "⚠ didn't show 3 times".
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Get('no-show-check')
  noShowCheck(@CurrentUser() user: AuthenticatedUser, @Query('phone') phone?: string, @Query('customerId') customerId?: string) {
    return this.bookings.noShowCheck(user, { phone, customerId });
  }

  // rt750: the coming bookings nobody can call. Declared before ':id'.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Get('no-contact')
  noContact(@CurrentUser() user: AuthenticatedUser) {
    return this.bookings.noContact(user);
  }

  // rt750: who made this booking, when, and whether the salon can reach the client.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Get(':id/made')
  made(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.made(user, id);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF, UserRole.SUPER_ADMIN)
  @Caps('bookings')
  @Get(':id')
  getOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.getById(user, id);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBookingDto) {
    return this.bookings.create(user, dto);
  }

  // The same booking, made at the till right after a sale — tagged so reports
  // can tell a counter rebook from a phone call.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post('counter')
  createAtCounter(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBookingDto) {
    return this.bookings.create(user, dto, 'counter');
  }

  // Every upcoming booking with nobody on it, through the engine once.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post('auto-assign-open')
  @HttpCode(200)
  autoAssignOpen(@CurrentUser() user: AuthenticatedUser) {
    return this.bookings.autoAssignOpen(user);
  }

  // Why nobody is on this booking (mode + the engine's filters, counted).
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Get(':id/assign-check')
  assignCheck(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.assignCheck(user, id);
  }

  // Run the assignment engine on a pending booking.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/auto-assign')
  @HttpCode(200)
  autoAssign(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.autoAssign(user, id);
  }

  // Process assignments whose staff did not respond in time (no-response).
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post('process-timeouts')
  @HttpCode(200)
  processTimeouts(@CurrentUser() user: AuthenticatedUser) {
    return this.bookings.processTimeouts(user);
  }

  // One service line, one technician — for multi-service visits where no single
  // tech can (or should) do everything.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/line-staff')
  @HttpCode(200)
  lineStaff(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: LineStaffDto) {
    return this.bookings.setLineStaff(user, id, dto);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/assign')
  @HttpCode(200)
  assign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AssignBookingDto,
  ) {
    return this.bookings.assign(user, id, dto.staffId);
  }

  // POST /api/bookings/:id/move { startTime, staffId? } — the calendar drag.
  // The front desk moves appointments all day; @Caps('bookings') still keeps
  // technicians (no salon screens) out.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/move')
  @HttpCode(200)
  move(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: MoveBookingDto,
  ) {
    return this.bookings.move(user, id, dto.startTime, dto.staffId, dto.outsideHours === true);
  }

  // The front desk moves appointments all day; @Caps('bookings') still keeps
  // technicians (no salon screens) out.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/reschedule')
  @HttpCode(200)
  reschedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RescheduleBookingDto,
  ) {
    return this.bookings.reschedule(user, id, dto.startTime, dto.outsideHours === true);
  }

  // The client wants their name / phone / email corrected.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Patch(':id/contact')
  contact(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: BookingContactDto) {
    return this.bookings.updateContact(user, id, dto);
  }

  // "Tìm khách": the booking belongs to someone else on file, or to a new client.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Patch(':id/customer')
  switchCustomer(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: BookingCustomerDto) {
    return this.bookings.switchCustomer(user, id, dto);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/table')
  @HttpCode(200)
  assignTable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AssignTableDto,
  ) {
    return this.bookings.assignTable(user, id, dto.tableId);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body?: { money?: 'refund' | 'keep' }) {
    // money: staff decide for this one booking what happens to a paid deposit (deposit-policy.ts).
    return this.bookings.cancel(user, id, body?.money ?? null);
  }

  // "Xác nhận" in the header's booking inbox: the salon says yes to a booking
  // a customer made online / by chat. This salon's bookings only.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/confirm')
  @HttpCode(200)
  confirm(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.confirmBySalon(user, id);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/arrive')
  @HttpCode(200)
  arrive(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.arrive(user, id);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/complete')
  @HttpCode(200)
  complete(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.complete(user, id);
  }

  // Manual status change in either direction — including reopening a finished
  // visit. Money and loyalty follow the status (see BookingsService.setStatus).
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/status')
  @HttpCode(200)
  setStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: SetStatusDto,
  ) {
    return this.bookings.setStatus(user, id, dto.status);
  }

  // Add services / drop lines / stretch the time on a visit already in progress.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/lines')
  @HttpCode(200)
  editLines(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: EditLinesDto,
  ) {
    return this.bookings.editLines(user, id, dto);
  }

  // The booking's note, written or cleared by the desk. This salon's bookings only.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Patch(':id/notes')
  notes(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: BookingNotesDto) {
    return this.bookings.updateNotes(user, id, dto.notes ?? null);
  }

  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings')
  @Post(':id/no-show')
  @HttpCode(200)
  noShow(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.noShow(user, id);
  }

  // Cancelling stays open to the desk; deleting an appointment for good is the owner's call.
  @Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
  @Caps('bookings.delete')
  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.bookings.remove(user, id);
  }
}
