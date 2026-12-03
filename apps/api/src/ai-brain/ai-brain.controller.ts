import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { IsArray, IsIn, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { Roles } from '../auth/decorators/roles.decorator';
import { Caps } from '../auth/decorators/caps.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { RateLimit } from '../common/security/rate-limit.guard';
import { AiBrainService } from './ai-brain.service';
import { AiInstructionsService } from './instructions.service';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';

/** The switches that may teach the bots: the brain itself, or any screen with a "Teach the AI" button. */
export const TEACH_KEYS = ['aiBrain', 'inbox', 'messengerAi', 'voiceAi'];

class SandboxMsgDto {
  @IsIn(['user', 'assistant']) role!: 'user' | 'assistant';
  @IsString() @MaxLength(2000) content!: string;
}
class SandboxDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => SandboxMsgDto) messages!: SandboxMsgDto[];
  @IsOptional() @IsIn(['voice', 'chat']) channel?: 'voice' | 'chat';
  @IsOptional() @IsString() @MaxLength(64) customerId?: string;
}
class MemoryNoteDto {
  @IsOptional() @IsString() @MaxLength(600) salonNote?: string;
  @IsOptional() @IsString() @MaxLength(1500) profile?: string;
}

/**
 * The salon's AI brain. Reading is for the marketing capability (the same
 * people who run the hotline and Messenger screens); changing it is for the
 * owner and managers, decided in the service.
 */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@Caps('marketing')
@Controller('ai-brain')
export class AiBrainController {
  constructor(private readonly brain: AiBrainService, private readonly instructions: AiInstructionsService) {}

  @Get('settings')
  settings(@CurrentUser() user: AuthenticatedUser) { return this.brain.settingsView(user); }

  // The brain is one JSON document; the service validates every field (brain-settings.ts).
  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature('aiBrain')
  @Patch('settings')
  save(@CurrentUser() user: AuthenticatedUser, @Body() dto: Record<string, unknown>) { return this.brain.updateBrain(user, dto); }

  /**
   * rt270b — the one switch an owner flips during the day: saved answers only
   * on / off. Not behind the AI-brain plan feature (it turns the AI OFF, it
   * never adds to it). Owner / manager only, own salon (updateBrain checks).
   */
  @Patch('answers-only')
  answersOnly(@CurrentUser() user: AuthenticatedUser, @Body() dto: { on?: unknown }) {
    return this.brain.updateBrain(user, { channels: { chat: { answersOnly: dto?.on === true } } });
  }

  /** Move the notes typed on the old Messenger / Hotline screens into the brain (once, with Undo). */
  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature('aiBrain')
  @Post('legacy/merge')
  mergeLegacy(@CurrentUser() user: AuthenticatedUser) { return this.brain.mergeLegacyNotes(user); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature('aiBrain')
  @Post('legacy/undo')
  undoLegacy(@CurrentUser() user: AuthenticatedUser) { return this.brain.undoLegacyMerge(user); }

  @Get('health')
  health(@CurrentUser() user: AuthenticatedUser, @Query('days') days?: string) { return this.brain.health(user, Number(days) || 7); }

  @Get('sessions')
  sessions(@CurrentUser() user: AuthenticatedUser, @Query('filter') filter?: string, @Query('take') take?: string) {
    return this.brain.listSessions(user, { filter, take: Number(take) || undefined });
  }

  @Get('sessions/:id')
  session(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.brain.sessionDetail(user, id); }

  @Get('callbacks')
  callbacks(@CurrentUser() user: AuthenticatedUser, @Query('all') all?: string) { return this.brain.listCallbacks(user, all !== '1'); }

  @Patch('callbacks/:id/done')
  done(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.brain.doneCallback(user, id, true); }

  @Patch('callbacks/:id/reopen')
  reopen(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.brain.doneCallback(user, id, false); }

  @Get('memories')
  memories(@CurrentUser() user: AuthenticatedUser, @Query('q') q?: string) { return this.brain.listMemories(user, q); }

  @Get('memories/:customerId')
  memory(@CurrentUser() user: AuthenticatedUser, @Param('customerId') id: string) { return this.brain.memoryDetail(user, id); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature('aiBrain')
  @Patch('memories/:customerId')
  note(@CurrentUser() user: AuthenticatedUser, @Param('customerId') id: string, @Body() dto: MemoryNoteDto) { return this.brain.noteMemory(user, id, dto); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature('aiBrain')
  @Delete('memories/:customerId')
  erase(@CurrentUser() user: AuthenticatedUser, @Param('customerId') id: string) { return this.brain.deleteMemory(user, id); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature('aiBrain')
  @RateLimit(30, 60_000)
  @Post('sandbox')
  sandbox(@CurrentUser() user: AuthenticatedUser, @Body() dto: SandboxDto) { return this.brain.sandbox(user, dto); }
  // ---- The owner's instructions (instructions.ts). Reading: anyone with the
  // screen; writing: owner / manager, decided in the service. Bodies are
  // cleaned field by field there (cleanInstruction).
  //
  // Teaching is reached from the Inbox too ("Teach the AI" under a bot reply),
  // so a salon handed the Inbox or a bot screen may correct its own bot even
  // while the AI brain screen itself stays with Lumio. Any ONE switch opens it.
  @Get('instructions')
  listInstructions(@CurrentUser() user: AuthenticatedUser) { return this.instructions.list(user); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @Post('instructions')
  createInstruction(@CurrentUser() user: AuthenticatedUser, @Body() dto: Record<string, unknown>) { return this.instructions.create(user, dto); }

  /** "This is how the AI reads your note" — before the owner saves it. Nothing stored. */
  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @RateLimit(30, 60_000)
  @Post('instructions/interpret')
  interpretInstruction(@CurrentUser() user: AuthenticatedUser, @Body() dto: Record<string, unknown>) { return this.instructions.preview(user, dto); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @RateLimit(30, 60_000)
  @Post('instructions/try')
  tryInstruction(@CurrentUser() user: AuthenticatedUser, @Body() dto: Record<string, unknown>) { return this.brain.tryInstruction(user, dto); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @Patch('instructions/:id')
  updateInstruction(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: Record<string, unknown>) { return this.instructions.update(user, id, dto); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @Delete('instructions/:id')
  deleteInstruction(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.instructions.remove(user, id); }

  // ---- Học từ link: the business's own documents (./knowledge-sources). Reading: anyone with
  // the screen; writing: owner / manager / Lumio, decided in the service.
  @Get('sources')
  listSources(@CurrentUser() user: AuthenticatedUser) { return this.brain.listSources(user); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @RateLimit(20, 60_000)
  @Post('sources')
  addSource(@CurrentUser() user: AuthenticatedUser, @Body() dto: Record<string, unknown>) { return this.brain.addSource(user, { url: dto?.url, label: dto?.label }); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @RateLimit(30, 60_000)
  @Post('sources/:id/refresh')
  refreshSource(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.brain.refreshSource(user, id); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @Patch('sources/:id')
  updateSource(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: Record<string, unknown>) { return this.brain.updateSource(user, id, { on: dto?.on, label: dto?.label }); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @Delete('sources/:id')
  removeSource(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.brain.removeSource(user, id); }

  // ---- Kiểm tra AI (./knowledge-test): questions from the documents, answered by the sandbox, graded.
  @Get('knowledge-test')
  lastTest(@CurrentUser() user: AuthenticatedUser) { return this.brain.lastTest(user); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @RateLimit(6, 60 * 60_000)
  @Post('knowledge-test')
  testKnowledge(@CurrentUser() user: AuthenticatedUser) { return this.brain.testKnowledge(user); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @RateLimit(20, 60 * 60_000)
  @Post('knowledge-test/turn-off-conflicts')
  turnOffConflicts(@CurrentUser() user: AuthenticatedUser) { return this.brain.turnOffConflicts(user); }

  // ---- Mô phỏng khách (./simulations): scripted customers, the sandbox, graded on conduct.
  @Get('simulations')
  lastSimulation(@CurrentUser() user: AuthenticatedUser) { return this.brain.lastSimulation(user); }

  @UseGuards(FeaturePolicyGuard)
  @RequiresFeature(...TEACH_KEYS)
  @RateLimit(6, 60 * 60_000)
  @Post('simulations')
  runSimulations(@CurrentUser() user: AuthenticatedUser, @Query('lang') lang?: string) { return this.brain.runSimulations(user, lang); }

  @Post('callbacks')
  addCallback(@CurrentUser() user: AuthenticatedUser, @Body() dto: Record<string, unknown>) { return this.brain.ownerCallback(user, dto); }
}
