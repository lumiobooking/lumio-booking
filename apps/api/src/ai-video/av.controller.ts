import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { BIG_UPLOAD, DropSpool, type InFile } from '../uploads/upload-spool';
import { UserRole } from '@prisma/client';
import { Readable } from 'stream';
import type { Request, Response } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthenticatedUser } from '../common/tenant/tenant-context';
import { FeaturePolicyGuard } from '../feature-policy/feature-policy.guard';
import { RequiresFeature } from '../feature-policy/requires-feature.decorator';
import { AiVideoService } from './av.service';
import { readFileToken } from './av.files';

type Upload = { buffer: Buffer; mimetype?: string; originalname?: string } | undefined;

/**
 * AI Video (rt339) — Ngọc's video desk inside the AI office. Same switch as
 * the office ('aiOffice', unannounced): a salon gets 403 until Super Admin
 * opens it; Lumio support and Super Admin pass. Tenant from the token only —
 * no route takes a tenant id.
 */
@Roles(UserRole.SALON_ADMIN, UserRole.STAFF)
@UseGuards(FeaturePolicyGuard)
@RequiresFeature('aiOffice')
@Controller('ai-video')
export class AiVideoController {
  constructor(private readonly svc: AiVideoService) {}

  @Get('projects')
  list(@CurrentUser() user: AuthenticatedUser) { return this.svc.list(user); }

  @Post('projects')
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.create(user, body ?? {}); }

  @Get('projects/:id')
  detail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.detail(user, id); }

  @Patch('projects/:id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.update(user, id, body ?? {}); }

  @Delete('projects/:id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.remove(user, id); }

  /** Footage: a clip or a photo, multipart (same 130 MB bound as the other media uploads). */
  @Post('projects/:id/footage')
  @UseInterceptors(FileInterceptor('file', BIG_UPLOAD), DropSpool)
  footage(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @UploadedFile() file: InFile, @Body() body: Record<string, unknown>) {
    return this.svc.addFootage(user, id, file, body ?? {});
  }

  @Delete('projects/:id/footage/:footageId')
  removeFootage(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Param('footageId') footageId: string) {
    return this.svc.removeFootage(user, id, footageId);
  }

  @Post('projects/:id/start')
  @HttpCode(200)
  start(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.svc.start(user, id); }

  @Post('projects/:id/act')
  @HttpCode(200)
  act(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.act(user, id, body ?? {}); }

  @Post('projects/:id/analyze')
  @HttpCode(200)
  analyze(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.analyze(user, id, body ?? {}); }

  @Post('projects/:id/chat')
  @HttpCode(200)
  chat(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.chat(user, id, body ?? {}); }

  @Post('projects/:id/restore')
  @HttpCode(200)
  restore(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: { version?: number }) { return this.svc.restore(user, id, Number(body?.version)); }

  @Post('projects/:id/tweak')
  @HttpCode(200)
  tweak(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.tweak(user, id, body ?? {}); }

  @Post('projects/:id/scenes')
  @HttpCode(200)
  scenes(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.restructure(user, id, body ?? {}); }

  // ---- rt342: AI voice-over, ideas, numbers after posting
  // rt524: free stock scenes (Pexels) — add to a draft video, and the salon's on/off switch
  @Post('projects/:id/stock')
  stock(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.addStock(user, id, body ?? {}); }

  @Get('projects/:id/media')
  mediaSearch(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Query('q') q: string) { return this.svc.mediaSearch(user, id, q); }

  @Post('projects/:id/media')
  mediaAction(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.mediaAction(user, id, body ?? {}); }

  @Get('stock-settings')
  stockSettings(@CurrentUser() user: AuthenticatedUser) { return this.svc.stockSettings(user); }

  @Patch('stock-settings')
  setStock(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.setStock(user, body ?? {}); }

  @Get('voices')
  voices(@CurrentUser() user: AuthenticatedUser) { return this.svc.voices(user); }

  @Post('projects/:id/voice')
  @HttpCode(200)
  voice(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.addVoice(user, id, body ?? {}); }

  @Post('ideas')
  @HttpCode(200)
  ideas(@CurrentUser() user: AuthenticatedUser) { return this.svc.ideas(user); }

  @Patch('projects/:id/stats')
  stats(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.svc.setStats(user, id, body ?? {}); }

  // ---- rt340: what Ngọc remembers about this salon
  @Get('brain')
  brain(@CurrentUser() user: AuthenticatedUser) { return this.svc.brain(user); }

  @Patch('brain')
  editBrain(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.editBrain(user, body ?? {}); }

  @Post('brain/learn')
  @HttpCode(200)
  learn(@CurrentUser() user: AuthenticatedUser, @Body() body: Record<string, unknown>) { return this.svc.learnSample(user, body ?? {}); }

  // ---- rt340: music & sound library (the salon's own + Lumio's shared)
  @Get('library')
  library(@CurrentUser() user: AuthenticatedUser) { return this.svc.library(user); }

  @Post('library')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 26_000_000 } }))
  addLibrary(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file: Upload, @Body() body: Record<string, unknown>) { return this.svc.addLibrary(user, file, body ?? {}); }

  @Patch('library/:libId')
  editLibrary(@CurrentUser() user: AuthenticatedUser, @Param('libId') libId: string, @Body() body: Record<string, unknown>) { return this.svc.editLibrary(user, libId, body ?? {}); }

  @Delete('library/:libId')
  removeLibrary(@CurrentUser() user: AuthenticatedUser, @Param('libId') libId: string) { return this.svc.removeLibrary(user, libId); }

  /** The MP4 the browser encoded → media host → Ngọc's task in the approval tray. */
  @Post('projects/:id/render')
  @UseInterceptors(FileInterceptor('file', BIG_UPLOAD), DropSpool)
  render(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @UploadedFile() file: InFile, @Body() body: Record<string, unknown>) {
    return this.svc.addRender(user, id, file, body ?? {});
  }
}

/**
 * The player's file road. The token (minted by the detail endpoint after the
 * tenant check) names exactly one file of one salon and expires; nothing else
 * can be fetched through here. Range requests pass through so the browser can
 * seek and decode without downloading the whole clip.
 */
@Controller('ai-video')
export class AiVideoFileController {
  @Public()
  @Get('file')
  async file(@Query('t') t: string, @Req() req: Request, @Res() res: Response) {
    const tok = readFileToken(t);
    if (!tok) {
      res.status(404).end();
      return;
    }
    const range = typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range) ? req.headers.range : undefined;
    let up: globalThis.Response;
    try {
      up = await fetch(tok.url, { headers: range ? { Range: range } : {}, redirect: 'follow', signal: AbortSignal.timeout(30_000) });
    } catch {
      res.status(502).end();
      return;
    }
    if (!up.ok || !up.body) {
      res.status(up.status === 404 ? 404 : 502).end();
      return;
    }
    res.status(up.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
      const v = up.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    if (!up.headers.get('accept-ranges')) res.setHeader('accept-ranges', 'bytes');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    const body = Readable.fromWeb(up.body as unknown as import('stream/web').ReadableStream);
    body.on('error', () => res.destroy());
    req.on('close', () => body.destroy());
    body.pipe(res);
  }
}
