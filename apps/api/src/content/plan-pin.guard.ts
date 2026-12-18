import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PostReviewService } from './post-review.service';
import { PIN_REQUIRED } from './plan-pin';

export const SKIP_PLAN_PIN = 'skipPlanPin';
/** The one route that takes the PIN itself. */
export const SkipPlanPin = () => SetMetadata(SKIP_PLAN_PIN, true);

/**
 * rt494 — every route behind the client's plan link needs the access key the
 * PIN screen hands out (header `x-plan-key`, or `?k=` for an <audio src>).
 * An unknown or revoked link passes through here and is refused by the
 * controller's own tenantOf, with the same message as before.
 */
@Injectable()
export class PlanPinGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly review: PostReviewService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(SKIP_PLAN_PIN, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<{ params?: Record<string, string>; headers?: Record<string, unknown>; query?: Record<string, unknown> }>();
    const token = String(req.params?.token ?? '');
    const tenantId = await this.review.resolveToken(token);
    if (!tenantId) return true; // the controller answers "link không còn hiệu lực"
    const raw = req.headers?.['x-plan-key'] ?? req.query?.k;
    const key = Array.isArray(raw) ? String(raw[0] ?? '') : String(raw ?? '');
    if (key && (await this.review.keyOk(tenantId, token, key))) return true;
    throw new UnauthorizedException({ statusCode: 401, code: PIN_REQUIRED, message: 'Nhập mật khẩu để xem.' });
  }
}
