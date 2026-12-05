import { agentScript, AGENT_VERSION } from './agent-scripts';

/** rt307 — Cá Ngừ's XP-80C printed only liên 1: liên 2 arrived while liên 1 was still printing. */
describe('rt307 the agent waits for a raster ticket to finish', () => {
  it('sleeps about 1 ms per dot row (max 8 s) after sending a raster ticket', () => {
    const s = agentScript();
    expect(s).toMatch(/\[LumioRaw\]::Send\(\$name, \$bytes\)[\s\S]{0,400}\$wait = \[Math\]::Min\(8000, 500 \+ \$hgt\)\s+Start-Sleep -Milliseconds \$wait/);
    expect(AGENT_VERSION).toMatch(/^[0-9a-f]{12}$/);
  });
});
