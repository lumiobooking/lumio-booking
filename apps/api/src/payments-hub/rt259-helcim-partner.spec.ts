/**
 * rt259 — Helcim partner: partner token on every call, a signup link per salon,
 * and a signed webhook that connects ONLY the salon whose id it carries.
 */
import { UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { isConnectedAccountId, newConnectedAccountId, partnerToken, readEvent, signWebhook, signupLink, verifierKey, verifyWebhook } from './helcim-partner';
import { HelcimPartnerService, HELCIM_SIGNUP_KEY } from './helcim-partner.service';

const KEY_B64 = Buffer.from('0123456789abcdef0123456789abcdef').toString('base64');

describe('rt259 helcim partner — pure parts', () => {
  it('partner token only from a well-formed env value', () => {
    expect(partnerToken({ HELCIM_PARTNER_TOKEN: ' abcDEF1234567890 ' } as never)).toBe('abcDEF1234567890');
    expect(partnerToken({ HELCIM_PARTNER_TOKEN: '' } as never)).toBeNull();
    expect(partnerToken({ HELCIM_PARTNER_TOKEN: 'has space x' } as never)).toBeNull();
  });
  it('a random connected-account id per salon, and the link carries pt + cid', () => {
    const a = newConnectedAccountId(); const b = newConnectedAccountId();
    expect(a).not.toBe(b);
    expect(isConnectedAccountId(a)).toBe(true);
    const u = new URL(signupLink('ptTOKEN123', a));
    expect(u.origin + u.pathname).toBe('https://hub.helcim.com/signup/register');
    expect(u.searchParams.get('pt')).toBe('ptTOKEN123');
    expect(u.searchParams.get('cid')).toBe(a);
  });
  it('accepts Helcim\'s signature, refuses a wrong one, a changed body or an old timestamp', () => {
    const key = verifierKey({ HELCIM_WEBHOOK_VERIFIER: KEY_B64 } as never)!;
    const now = 1_800_000_000; const ts = String(now);
    const body = '{"event":"approved"}';
    const sig = `v1,${signWebhook(key, 'msg_1', ts, body)}`;
    expect(verifyWebhook(key, { id: 'msg_1', timestamp: ts, signature: sig }, body, now)).toBe(true);
    expect(verifyWebhook(key, { id: 'msg_1', timestamp: ts, signature: `v1,bad v1,${signWebhook(key, 'msg_1', ts, body)}` }, body, now)).toBe(true);
    expect(verifyWebhook(key, { id: 'msg_1', timestamp: ts, signature: sig }, body + ' ', now)).toBe(false);
    expect(verifyWebhook(key, { id: 'msg_2', timestamp: ts, signature: sig }, body, now)).toBe(false);
    expect(verifyWebhook(key, { id: 'msg_1', timestamp: ts, signature: sig }, body, now + 3600)).toBe(false);
  });
  it('reads only connected-account events with our own id shape', () => {
    expect(readEvent({ event: 'approved', connectedAccountId: 'lm_abcdefghijklmnopqrstuv', apiToken: 'tok_abcdefghijklmnop' }))
      .toEqual({ event: 'approved', connectedAccountId: 'lm_abcdefghijklmnopqrstuv', apiToken: 'tok_abcdefghijklmnop' });
    expect(readEvent({ event: 'approved', connectedAccountId: 'someone-else' })).toBeNull();
    expect(readEvent(null)).toBeNull();
  });
});

describe('rt259 helcim partner — the webhook connects only the matching salon', () => {
  const CID_A = 'lm_aaaaaaaaaaaaaaaaaaaaaaaa';
  function make() {
    const saved: { tenantId: string; provider: string; secret: string }[] = [];
    const settings: Record<string, { cid: string; status: string; at: string }> = { 'salon-a': { cid: CID_A, status: 'link', at: '' }, 'salon-b': { cid: 'lm_bbbbbbbbbbbbbbbbbbbbbbbb', status: 'link', at: '' } };
    const prisma = {
      setting: {
        findFirst: jest.fn(async ({ where }: { where: { key: string; value: { equals: string } } }) => {
          const hit = Object.entries(settings).find(([, v]) => where.key === HELCIM_SIGNUP_KEY && v.cid === where.value.equals);
          return hit ? { tenantId: hit[0] } : null;
        }),
        findUnique: jest.fn(async ({ where }: { where: { tenantId_key: { tenantId: string } } }) => (settings[where.tenantId_key.tenantId] ? { value: settings[where.tenantId_key.tenantId] } : null)),
        upsert: jest.fn(async ({ where, update }: { where: { tenantId_key: { tenantId: string } }; update: { value: { cid: string; status: string; at: string } } }) => { settings[where.tenantId_key.tenantId] = update.value; return {}; }),
      },
      auditLog: { create: jest.fn(async () => ({})) },
      paymentConnection: { findUnique: jest.fn(async () => null) },
    };
    const creds = { save: jest.fn(async (tenantId: string, provider: string, cred: { secret: string }) => { saved.push({ tenantId, provider, secret: cred.secret }); return {}; }) };
    const helcim = { verifyCredential: jest.fn(async () => ({ ok: true, currency: 'USD', capabilities: {} })), capabilities: () => ({}) };
    return { s: new HelcimPartnerService(prisma as never, creds as never, helcim as never), saved, settings };
  }
  const OLD = { ...process.env };
  beforeEach(() => { process.env.HELCIM_WEBHOOK_VERIFIER = KEY_B64; process.env.PAYMENT_ENC_KEY = process.env.PAYMENT_ENC_KEY || Buffer.alloc(32, 7).toString('base64'); process.env.HELCIM_PARTNER_TOKEN = 'ptTOKEN1234567890'; });
  afterAll(() => { process.env = OLD; });

  function signed(body: object) {
    const raw = Buffer.from(JSON.stringify(body));
    const ts = String(Math.floor(Date.now() / 1000));
    const key = verifierKey()!;
    return { headers: { id: 'msg_9', timestamp: ts, signature: `v1,${signWebhook(key, 'msg_9', ts, raw)}` }, raw };
  }

  it('approved → that salon (and only that salon) gets its own Helcim token, stored through the encrypted store', async () => {
    const { s, saved, settings } = make();
    const { headers, raw } = signed({ event: 'approved', connectedAccountId: CID_A, apiToken: 'tok_salonA_abcdefghijk' });
    await s.webhook(headers, raw);
    expect(saved).toEqual([{ tenantId: 'salon-a', provider: 'helcim', secret: 'tok_salonA_abcdefghijk' }]);
    expect(settings['salon-a'].status).toBe('approved');
    expect(settings['salon-b'].status).toBe('link');
  });
  it('rt394: approved without a usable token says so — nothing is connected, the status is "approved_no_token"', async () => {
    const { s, saved, settings } = make();
    const { headers, raw } = signed({ event: 'approved', connectedAccountId: CID_A });
    expect(await s.webhook(headers, raw)).toEqual({ ok: true });
    expect(saved).toHaveLength(0);
    expect(settings['salon-a'].status).toBe('approved_no_token');
  });
  it('an unsigned or forged call changes nothing', async () => {
    const { s, saved } = make();
    const { raw } = signed({ event: 'approved', connectedAccountId: CID_A, apiToken: 'tok_salonA_abcdefghijk' });
    await expect(s.webhook({ id: 'msg_9', timestamp: String(Math.floor(Date.now() / 1000)), signature: 'v1,AAAA' }, raw)).rejects.toThrow(UnauthorizedException);
    expect(saved).toHaveLength(0);
  });
  it('an id we never issued is ignored', async () => {
    const { s, saved } = make();
    const { headers, raw } = signed({ event: 'approved', connectedAccountId: 'lm_zzzzzzzzzzzzzzzzzzzzzzzz', apiToken: 'tok_x_abcdefghijklmnop' });
    expect(await s.webhook(headers, raw)).toEqual({ ok: true, ignored: true });
    expect(saved).toHaveLength(0);
  });
  it('without the verifier configured Helcim gets a 503 (it retries later)', async () => {
    delete process.env.HELCIM_WEBHOOK_VERIFIER;
    const { s } = make();
    await expect(s.webhook({}, Buffer.from('{}'))).rejects.toThrow(ServiceUnavailableException);
  });
  it('the signup link is the caller\'s salon\'s own, made once and reused', async () => {
    const { s, settings } = make();
    const a = await s.signupLinkFor({ role: UserRole.SALON_ADMIN, tenantId: 'salon-a', userId: 'u' } as never);
    expect(new URL(a.url).searchParams.get('cid')).toBe(CID_A);
    const c = await s.signupLinkFor({ role: UserRole.SALON_ADMIN, tenantId: 'salon-c', userId: 'u' } as never);
    const cidC = new URL(c.url).searchParams.get('cid');
    expect(cidC).not.toBe(CID_A);
    expect(settings['salon-c'].cid).toBe(cidC);
  });
  it('rt394: a token with any printable characters is read; spaces are not', () => {
    expect(readEvent({ event: 'approved', connectedAccountId: 'lm_abcdefghijklmnopqrstuv', apiToken: 'aB3!#xY9=+/zQ8*k2$' })?.apiToken).toBe('aB3!#xY9=+/zQ8*k2$');
    expect(readEvent({ event: 'approved', connectedAccountId: 'lm_abcdefghijklmnopqrstuv', apiToken: 'has a space in it here' })?.apiToken).toBeNull();
  });
});
