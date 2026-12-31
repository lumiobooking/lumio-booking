import { Controller, Get } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { ProgramDeskService } from './program-desk.service';

/** rt753 — the agency page: the client programs of my team's shops. Platform staff only. */
@Roles('SUPPORT' as UserRole, UserRole.SUPER_ADMIN)
@Controller('support/programs')
export class ProgramDeskController {
  constructor(private readonly svc: ProgramDeskService) {}
  @Get()
  list(@CurrentUser() user: AuthenticatedUser) { return this.svc.list(user); }
}
