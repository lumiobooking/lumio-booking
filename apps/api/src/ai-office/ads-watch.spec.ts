import { adFindings, currentApproved, mergeCampaigns } from './ads-watch';

const week = { data: [
  { campaign_id: 'c1', campaign_name: 'Noel', spend: '84.50', clicks: '120', actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '9' }, { action_type: 'link_click', value: '100' }] },
  { campaign_id: 'c2', campaign_name: 'Combo', spend: '30', clicks: '40', actions: [{ action_type: 'link_click', value: '40' }] },
] };
const yest = { data: [{ campaign_id: 'c1', spend: '20' }, { campaign_id: 'c2', spend: '5' }] };
const three = { data: [{ campaign_id: 'c1', spend: '45' }] };
const list = { data: [{ id: 'c1', name: 'Noel', effective_status: 'ACTIVE' }, { id: 'c2', name: 'Combo', effective_status: 'PAUSED' }] };

describe('rt338 Khoa — reading the ad account', () => {
  it('one row per campaign; only messages / leads count as results, not clicks', () => {
    const r = mergeCampaigns(week, yest, three, list);
    expect(r[0]).toEqual(expect.objectContaining({ id: 'c1', status: 'ACTIVE', spend7dCents: 8450, spendYesterdayCents: 2000, spend3dCents: 4500, results7d: 9 }));
    expect(r[1]).toEqual(expect.objectContaining({ id: 'c2', status: 'PAUSED', results7d: 0 }));
  });
  it('nothing from Meta = nothing invented', () => {
    expect(mergeCampaigns(null, null, null, null)).toEqual([]);
  });
});

describe('rt338 Khoa — what to tell the owner', () => {
  const rows = mergeCampaigns(week, yest, three, list);
  it('overspend: yesterday above 115% of the approved daily budget', () => {
    const f = adFindings(rows, { dailyCents: 2000, until: '2026-12-20', title: 'x' }, '2026-12-08');
    expect(f.map((x) => x.kind)).toContain('overspend');
  });
  it('within budget: no overspend', () => {
    const f = adFindings(rows, { dailyCents: 3000, until: '2026-12-20', title: 'x' }, '2026-12-08');
    expect(f.map((x) => x.kind)).not.toContain('overspend');
  });
  it('a campaign that spent and brought no one is named', () => {
    const f = adFindings(rows, null, '2026-12-08');
    expect(f).toEqual([expect.objectContaining({ kind: 'no_results', campaign: 'Combo' })]);
  });
  it('approved but nothing spent in 3 days: idle', () => {
    const quiet = mergeCampaigns({ data: [] }, { data: [] }, { data: [] }, { data: [] });
    expect(adFindings(quiet, { dailyCents: 1500, until: '2026-12-20', title: 'x' }, '2026-12-08').map((x) => x.kind)).toEqual(['idle']);
  });
  it('an expired budget is not watched', () => {
    const quiet = mergeCampaigns({ data: [] }, { data: [] }, { data: [] }, { data: [] });
    expect(adFindings(quiet, { dailyCents: 1500, until: '2026-12-01', title: 'x' }, '2026-12-08')).toEqual([]);
  });
  it('the running budget is the newest approved one, ending after its days', () => {
    const a = currentApproved([{ title: 'Noel', payload: { dailyCents: 1500, days: 14 }, decidedAt: new Date('2026-12-01T03:00:00Z') }], (d) => d.toISOString().slice(0, 10));
    expect(a).toEqual({ dailyCents: 1500, until: '2026-12-14', title: 'Noel' });
  });
});
