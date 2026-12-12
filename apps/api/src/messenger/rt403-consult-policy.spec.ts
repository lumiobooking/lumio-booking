/**
 * rt403 — "AI đang chi tiết các gói và nội dung nội bộ quá… tôi muốn điều
 * hướng khách hàng liên hệ." A third quote policy, 'consult': every no-price
 * gate of 'sales', plus the rule that leads to a call instead of a catalogue.
 */
jest.mock('@prisma/client', () => ({ ...jest.requireActual('@prisma/client'), AppointmentStatus: { CANCELLED: 'CANCELLED' } }));
import { readFileSync } from 'fs';
import { join } from 'path';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { CONSULT_RULE, policyOf, readsLikeABrochure } from './quote-guards';
import { UpdateMessengerDto } from './dto/messenger.dto';

describe('rt403 the consult policy', () => {
  it('reads the three policies, and anything else is the safe one (no price)', () => {
    expect(policyOf('facts')).toBe('facts');
    expect(policyOf('consult')).toBe('consult');
    expect(policyOf('sales')).toBe('sales');
    expect(policyOf(undefined)).toBe('sales');
    expect(policyOf('anything')).toBe('sales');
  });

  it('the save form accepts it (the screen sends its whole form on every save)', async () => {
    const ok = await validate(plainToInstance(UpdateMessengerDto, { quotePolicy: 'consult' }));
    expect(ok.filter((e) => e.property === 'quotePolicy')).toEqual([]);
    const bad = await validate(plainToInstance(UpdateMessengerDto, { quotePolicy: 'everything' }));
    expect(bad.some((e) => e.property === 'quotePolicy')).toBe(true);
  });

  it('a list of four or more items is a brochure; a short answer is not', () => {
    expect(readsLikeABrochure('Dạ bên em có:\n▸ Gói Starter\n▸ Gói Growth\n▸ Gói Pro\n▸ Gói Website')).toBe(true);
    expect(readsLikeABrochure('1. Đăng bài\n2. Chạy quảng cáo\n3. Google Maps\n4. Website')).toBe(true);
    expect(readsLikeABrochure('Dạ có ạ. Tiệm mình đang muốn ưu tiên thêm khách mới hay lên Google Maps ạ?')).toBe(false);
    expect(readsLikeABrochure('▸ Thêm khách mới từ Google Maps\n▸ Khách cũ quay lại đều hơn\n▸ Tin nhắn được trả lời ngay')).toBe(false);
  });

  it('the rule says the four things the owner asked for', () => {
    expect(CONSULT_RULE).toMatch(/do NOT list packages/);
    expect(CONSULT_RULE).toMatch(/NEVER share internal matters/);
    expect(CONSULT_RULE).toMatch(/offer_choices with GOALS/);
    expect(CONSULT_RULE).toMatch(/WHEN a call suits them/);
  });

  // The wiring, read from the source: the policy is this salon's own setting,
  // it never turns the price tools back on, and the gate only runs for it.
  const src = readFileSync(join(__dirname, 'messenger.service.ts'), 'utf8');
  it('consult never lets the bot quote: price tools and the price gate stay as under "sales"', () => {
    expect(src).toContain("const quotes = ctx.mode !== 'sales' || ctx.quotePolicy === 'facts';");
    expect(src).toContain("const consult = ctx.mode === 'sales' && ctx.quotePolicy === 'consult';");
    expect(src).toContain("NO_QUOTE_RULE + '\\n' + (consult ? CONSULT_RULE + '\\n' : '')");
    expect(src).toContain('if (consult && text && !brochureRetried && readsLikeABrochure(text))');
  });
  it('the policy is read from the one connection row of the salon in hand', () => {
    expect(src).toContain('policyOf((conn as unknown as { quotePolicy?: string }).quotePolicy)');
    expect(src).toContain("this.prisma.messengerConnection.findUnique({ where: { tenantId } })");
  });
});
