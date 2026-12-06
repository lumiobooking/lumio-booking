import { readFileSync } from 'fs';
import { join } from 'path';
import { frustration, frustrationRule } from './frustration';

/** rt313 — an upset or stuck caller is offered a person early. */
describe('rt313 frustration on the hotline', () => {
  it.each([
    'This is ridiculous, you are not listening',
    'I already told you that, how many times',
    'Can I speak to the manager please',
    'I want to talk to a real person',
    'trời ơi tôi nói rồi mà',
    'cho tôi gặp chủ tiệm',
    'bực mình quá, máy móc quá',
  ])('upset: %s', (t) => expect(frustration([], t)).toBe('angry'));

  it.each([
    'Can I book a gel manicure on Friday at 3?',
    'My nails look terrible, I need a repair',
    'Cho em đặt lịch sơn gel chiều mai',
    'What time do you close?',
    // rt320: a question about the AI, and asking for the owner as a technician, are not anger.
    'are you a robot?',
    'Is the owner in today? I want her to do my nails',
  ])('fine: %s', (t) => expect(frustration([], t)).toBeNull());

  it('the same request a third time is a loop', () => {
    const h = [
      { role: 'user', content: 'I want to move my appointment to Saturday morning' },
      { role: 'assistant', content: 'Which appointment?' },
      { role: 'user', content: 'move my appointment to Saturday morning please' },
      { role: 'assistant', content: 'What time?' },
    ];
    expect(frustration(h, 'I said move my appointment to Saturday morning')).toBe('looping');
    expect(frustration(h.slice(0, 2), 'move my appointment to Saturday morning')).toBeNull();
  });

  it('offers a transfer where the line can, a call back where it cannot', () => {
    expect(frustrationRule('angry', true)).toMatch(/transfer_to_human/);
    expect(frustrationRule('looping', false)).toMatch(/request_callback/);
    expect(frustrationRule('looping', false)).not.toMatch(/transfer_to_human/);
  });

  it('wired into the turn (not the cached part of the prompt)', () => {
    const s = readFileSync(join(__dirname, 'voice.service.ts'), 'utf8');
    expect(s).toMatch(/const turnPart = \[\n\s+upset \? frustrationRule\(upset, canTransfer\) : '',/);
  });
});
