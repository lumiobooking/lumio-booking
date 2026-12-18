import { lumioPays, platformSids } from './lumio-pays';

const LUMIO = 'AC' + 'a'.repeat(32); // a made-up SID — never a real account in a test
const OWN = 'AC11111111111111111111111111111111';

describe('rt493 — the plan limits hold for every text Lumio pays for', () => {
  const rows = [
    { tenantId: 'a', sid: LUMIO }, { tenantId: 'b', sid: LUMIO }, { tenantId: 'c', sid: LUMIO },
    { tenantId: 'd', sid: OWN }, { tenantId: 'e', sid: '' }, { tenantId: 'f', sid: 'not-a-sid' },
  ];
  it('a SID shared by several salons is Lumio\'s; a salon\'s own account is not', () => {
    const p = platformSids({}, rows);
    expect(p.has(LUMIO)).toBe(true);
    expect(p.has(OWN)).toBe(false);
  });
  it('the env SID and the listed SIDs count even when unshared', () => {
    expect(platformSids({ TWILIO_PLATFORM_SIDS: ` ${OWN} , x` }, []).has(OWN)).toBe(true);
    expect(platformSids({ TWILIO_ACCOUNT_SID: OWN }, []).has(OWN)).toBe(true);
  });
  it('a copy of Lumio\'s account is gated; a salon\'s own account and Vietnam are not', () => {
    const p = platformSids({}, rows);
    expect(lumioPays({ sms: true, vn: false, platformTwilio: false, ownTwilio: true, sid: LUMIO, platform: p })).toBe(true);
    expect(lumioPays({ sms: true, vn: false, platformTwilio: false, ownTwilio: true, sid: OWN, platform: p })).toBe(false);
    expect(lumioPays({ sms: true, vn: true, platformTwilio: false, ownTwilio: true, sid: LUMIO, platform: p })).toBe(false);
    expect(lumioPays({ sms: true, vn: false, platformTwilio: true, ownTwilio: false, sid: null, platform: p })).toBe(true);
    expect(lumioPays({ sms: false, vn: false, platformTwilio: true, ownTwilio: false, sid: null, platform: p })).toBe(false);
  });
});
