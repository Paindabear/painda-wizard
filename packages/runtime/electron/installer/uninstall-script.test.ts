import { describe, it, expect } from 'vitest';
import { buildUninstallScript } from './uninstall-script';

const baseOpts = {
  installPath: 'C:\\Users\\Test\\AppData\\Local\\My App',
  appId: 'com.example.app',
  appName: 'My App',
  publisher: 'Acme Inc.',
  desktopShortcut: true,
  startMenuShortcut: true,
  launchOnStartup: false,
};

describe('buildUninstallScript', () => {
  it('produces a valid PS script for happy-path inputs', () => {
    const out = buildUninstallScript(baseOpts);
    expect(out).toContain(`$appName   = 'My App'`);
    expect(out).toContain(`$installDir = 'C:\\Users\\Test\\AppData\\Local\\My App'`);
    expect(out).toContain(`'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + 'com.example.app'`);
    expect(out).toContain(`Remove-Item -LiteralPath $lnk -Force`);          // desktop branch
    expect(out).toContain(`Microsoft\\Windows\\Start Menu\\Programs\\' + 'Acme Inc.'`);
    expect(out).not.toContain(`Run`);  // no autostart removal block
  });

  it('omits autostart removal when launchOnStartup is false', () => {
    expect(buildUninstallScript(baseOpts)).not.toContain('HKCU:\\\\Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Run');
  });

  it('includes autostart removal when launchOnStartup is true', () => {
    const out = buildUninstallScript({ ...baseOpts, launchOnStartup: true });
    expect(out).toContain(`$runKey = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'`);
    expect(out).toContain(`Remove-ItemProperty -Path $runKey -Name 'com.example.app'`);
  });

  it('skips desktop shortcut block when desktopShortcut=false', () => {
    const out = buildUninstallScript({ ...baseOpts, desktopShortcut: false });
    expect(out).not.toContain(`GetFolderPath('Desktop')`);
  });

  it('falls back to single-file start-menu removal for Unknown Publisher', () => {
    const out = buildUninstallScript({ ...baseOpts, publisher: 'Unknown Publisher' });
    expect(out).toContain(`Programs\\' + $appName + '.lnk'`);
    expect(out).not.toContain(`'Unknown Publisher'`);
  });

  it('escapes single quotes in app name (D\'Andrea)', () => {
    const out = buildUninstallScript({ ...baseOpts, appName: "D'Andrea Tools" });
    // PS literal: 'D''Andrea Tools'
    expect(out).toContain(`$appName   = 'D''Andrea Tools'`);
  });

  it('treats $(...) and backticks in app name as literal text', () => {
    const evil = '$(calc) `Get-Process`';
    const out = buildUninstallScript({ ...baseOpts, appName: evil });
    // The malicious payload appears INSIDE single quotes only — never
    // unquoted, never inside double quotes (which would expand it).
    const literal = `'${evil}'`;
    expect(out).toContain(`$appName   = ${literal}`);
    // No double-quoted occurrence of the payload.
    expect(out).not.toContain(`"${evil}"`);
  });

  it('strips CR/LF from the header comment', () => {
    const out = buildUninstallScript({ ...baseOpts, appName: 'Line1\nLine2\rLine3' });
    const headerLine = out.split('\r\n', 1)[0];
    expect(headerLine).toBe('# Uninstaller for Line1 Line2 Line3');
  });

  it('uses CRLF line endings (Windows-friendly)', () => {
    const out = buildUninstallScript(baseOpts);
    // First newline must be \r\n.
    expect(out.indexOf('\r\n')).toBeGreaterThan(0);
    // No bare \n that isn't part of a \r\n.
    const bareLf = /[^\r]\n/.test(out);
    expect(bareLf).toBe(false);
  });

  it('properly escapes installPath with apostrophe', () => {
    const out = buildUninstallScript({
      ...baseOpts,
      installPath: "C:\\Users\\D'Andrea\\AppData\\Local\\My App",
    });
    expect(out).toContain(`$installDir = 'C:\\Users\\D''Andrea\\AppData\\Local\\My App'`);
  });
});
