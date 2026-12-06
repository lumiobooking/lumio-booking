import { readFileSync } from 'fs';
import { join } from 'path';
import { looksLikeRobocall, maxCallMs, robocallBye, tooLongBye } from './call-limits';
import { wantsSummary } from './call-summary';
import { END_REASON_LABEL } from '../ai-brain/brain-rules';

/** rt315 — robocalls are hung up on; endless calls are wrapped up. */
describe('rt315 call limits', () => {
  it.each([
    'Hello, this is an automated message regarding your Google business listing which will be suspended',
    'Press 1 to speak to an agent about lowering your credit card interest rate',
    "We've been trying to reach you about your car's extended warranty",
    'This is a final notice about your Google listing, press 1 to verify',
    'Đây là cuộc gọi tự động, bấm phím 1 để gặp nhân viên',
  ])('robocall: %s', (t) => expect(looksLikeRobocall(t, 0)).toBe(true));

  it.each([
    'Hi, can I book a pedicure for Saturday?',
    'Do you have availability today around 3?',
    'Hi this is Lisa, I need to move my appointment',
    'Cho em đặt lịch làm móng chiều nay',
  ])('a real caller: %s', (t) => expect(looksLikeRobocall(t, 0)).toBe(false));

  it('only on the first lines of a call — later words never hang up a real customer', () => {
    expect(looksLikeRobocall('press 1 to speak to someone', 3)).toBe(false);
  });

  it('length limit: 15 minutes, settable 3–60', () => {
    expect(maxCallMs({})).toBe(15 * 60_000);
    expect(maxCallMs({ VOICE_MAX_CALL_MIN: '20' })).toBe(20 * 60_000);
    expect(maxCallMs({ VOICE_MAX_CALL_MIN: '1' })).toBe(15 * 60_000);
    expect(tooLongBye('vi-VN')).toMatch(/gọi lại/);
    expect(robocallBye('en-US')).toMatch(/Goodbye/);
  });

  it('spam calls get no owner summary and are named on the health page', () => {
    expect(wantsSummary({ outcome: 'spam', transcript: [{ role: 'user', content: 'press 1 now' }] })).toBe(false);
    expect(END_REASON_LABEL.spam.vi).toMatch(/rác/);
    expect(END_REASON_LABEL.too_long.vi).toMatch(/thời lượng/);
  });

  it('wired at the top of each turn, before the model is asked', () => {
    const s = readFileSync(join(__dirname, 'voice.service.ts'), 'utf8');
    const w = s.indexOf('private async turnWork(');
    const robo = s.indexOf('if (looksLikeRobocall(speech, callerTurns))', w);
    expect(robo).toBeGreaterThan(w);
    expect(robo).toBeLessThan(s.indexOf('const agentRun = this.runAgent(', w));
    expect(s).toMatch(/await this\.finalize\(call\.id, 'spam', null, 'spam'\);/);
  });
});
