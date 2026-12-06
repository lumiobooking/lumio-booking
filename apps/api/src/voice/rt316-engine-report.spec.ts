import { engineReport } from './engine-report';

/** rt316 — Super Admin can see which hotline features are on, never the secrets. */
describe('rt316 engine report', () => {
  it('reports switches and counts only', () => {
    const r = engineReport({ VOICE_RELAY_NUMBERS: '+15125550100', OPENAI_API_KEY: 'sk-secret' }, ['+15125550100', '+15125550101', null]);
    expect(r).toEqual({ relay: 'some', linesOnRelay: 1, linesTotal: 2, streaming: true, transcription: true, maxCallMin: 15 });
    expect(JSON.stringify(r)).not.toMatch(/sk-secret|5550100/);
    expect(engineReport({ VOICE_RELAY_NUMBERS: '*', VOICE_STREAM: '0' }, ['+1']).relay).toBe('all');
    expect(engineReport({}, ['+1'])).toMatchObject({ relay: 'off', linesOnRelay: 0, transcription: false });
  });
});
