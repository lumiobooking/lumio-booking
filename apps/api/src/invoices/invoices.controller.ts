import { Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { RateLimit } from '../common/security/rate-limit.guard';
import { UserRole } from '@prisma/client';
import { InvoicesService } from './invoices.service';
import { InvoicesScheduler } from './invoices.scheduler';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser, resolveTenantScope } from '../common/tenant/tenant-context';

/** Public hosted-invoice page: view details, start payment, confirm on return. */
@Public()
@Controller('public/invoices')
export class PublicInvoicesController {
  constructor(private readonly svc: InvoicesService) {}

  @Get(':token')
  get(@Param('token') token: string) {
    return this.svc.getPublic(token);
  }

  @Post(':token/checkout')
  checkout(@Param('token') token: string) {
    return this.svc.startCheckout(token);
  }

  @Post(':token/confirm')
  confirm(@Param('token') token: string, @Body() body: { sessionId?: string }) {
    return this.svc.confirm(token, body?.sessionId ?? '');
  }
}

/** Salon owner: their own invoices (shown in the Billing → Invoices tab). */
@Roles(UserRole.SALON_ADMIN)
@Controller('billing')
export class SalonInvoicesController {
  constructor(private readonly svc: InvoicesService) {}

  @Get('invoices')
  mine(@CurrentUser() user: AuthenticatedUser) {
    const tenantId = resolveTenantScope(user);
    return tenantId ? this.svc.listForTenant(tenantId) : [];
  }

  /** rt264: pay usage credit in advance (own salon only): { amountCents }. */
  @Post('usage-credit/top-up')
  @RateLimit(6, 60_000)
  topUp(@CurrentUser() user: AuthenticatedUser, @Body() body: { amountCents?: unknown }) {
    const tenantId = resolveTenantScope(user);
    if (!tenantId) throw new NotFoundException('No salon');
    return this.svc.topUp(tenantId, body?.amountCents, user.userId ?? null);
  }
}

/** Super Admin: platform-wide invoice management. */
@Roles(UserRole.SUPER_ADMIN)
@Controller('admin/invoices')
export class AdminInvoicesController {
  constructor(private readonly svc: InvoicesService, private readonly scheduler: InvoicesScheduler) {}

  @Get()
  list() {
    return this.svc.adminList();
  }

  @Post(':id/resend')
  resend(@Param('id') id: string) {
    return this.svc.sendInvoiceEmail(id, true).then((sent) => ({ sent }));
  }

  @Post(':id/void')
  void(@Param('id') id: string) {
    return this.svc.voidInvoice(id);
  }

  /** rt264: an open invoice was paid by wire / cash / check — confirm it (opens the salon's overage). */
  @Post(':id/mark-paid')
  markPaid(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { method?: unknown; ref?: unknown }) {
    return this.svc.adminMarkPaid(user.userId ?? null, id, body ?? {});
  }

  /** rt264: usage credit received outside the gateways: { tenantId, amountCents, method, ref }. */
  @Post('credit')
  credit(@CurrentUser() user: AuthenticatedUser, @Body() body: { tenantId?: unknown; amountCents?: unknown; method?: unknown; ref?: unknown }) {
    return this.svc.adminCredit(user.userId ?? null, body ?? {});
  }

  /** Run the month-end + renewal sweep immediately (idempotent). For testing/support. */
  @Post('run-now')
  runNow() {
    return this.scheduler.runOnce();
  }

  /** Send a sample invoice email to confirm the platform email is configured. */
  @Post('test-email')
  testEmail(@Body() body: { email?: string }) {
    return this.svc.sendTestEmail(body?.email || '');
  }

  /** Ask Brevo what is actually wrong when a test doesn't arrive. */
  @Post('email-diagnose')
  diagnose() {
    return this.svc.diagnoseEmail();
  }
}
