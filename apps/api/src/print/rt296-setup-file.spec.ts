import { psLine, runLine, setupBat } from './print-devices.logic';
import { installScript } from './agent-scripts';

const url = 'https://lumio-api-uqm6.onrender.com/api/print-agent/i/ABCD2345';

describe('rt296 the printer setup never just flashes and closes', () => {
  it('the Run-box line fits Windows, works on PowerShell 2 and stays open on an error', () => {
    const l = runLine(url);
    expect(l.length).toBeLessThan(260);
    expect(l).toContain('SecurityProtocol=3072');
    expect(l).toContain(`DownloadString('${url}')`);
    expect(l).not.toMatch(/\birm\b/);
    expect(l).toMatch(/catch\{\$_;Read-Host\}/);
  });
  it('a line for an open PowerShell window, when starting powershell.exe is refused', () => {
    expect(psLine(url)).toBe(`[Net.ServicePointManager]::SecurityProtocol=3072;iex(New-Object Net.WebClient).DownloadString('${url}')`);
    expect(psLine(url)).not.toMatch(/^powershell/);
  });
  it('the .bat file says what it is doing and pauses when setup fails', () => {
    const b = setupBat(url);
    expect(b.startsWith('@echo off\r\n')).toBe(true);
    expect(b).toContain('dang tai bo cai dat');
    expect(b).toContain(runLine(url));
    expect(b).toMatch(/if errorlevel 1 \(\r\n[\s\S]*pause\r\n\)/);
    expect(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(b)).toBe(true); // plain ASCII: cmd reads it in any code page
  });
  it('setup still finishes when the security software refuses to start the agent from PowerShell', () => {
    const s = installScript('https://x/api', 'ABCD2345');
    expect(s).toContain('Shell.Application');
    expect(s).toContain('Khoi dong lai may tinh');
  });
  it('the setup screen downloads the server file and offers the in-window line', () => {
    const src0 = require('fs').readFileSync(require('path').join(__dirname, '../../../web/src/components/PrintersPanel.tsx'), 'utf8') as string;
    expect(src0).toContain('inst.psLine');
  });
  it('the setup screen downloads the server file', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../../web/src/components/PrintersPanel.tsx'), 'utf8') as string;
    expect(src).toMatch(/new Blob\(\[inst\.bat \?\?/);
  });
});
