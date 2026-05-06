import { describe, it, expect, beforeAll } from 'vitest';
import * as path from 'node:path';
import * as os from 'node:os';
import * as fs from 'node:fs';
import {
  assertSafeOpenUrl,
  assertSafeInstallPath,
  psSingleQuote,
  compareSemver,
  sha256OfFile,
} from './security';

// ---------------------------------------------------------------------------
// assertSafeOpenUrl
// ---------------------------------------------------------------------------
describe('assertSafeOpenUrl', () => {
  it('accepts http and https URLs', () => {
    expect(assertSafeOpenUrl('http://example.com/path')).toContain('example.com');
    expect(assertSafeOpenUrl('https://example.com/path?q=1')).toContain('example.com');
  });

  it('rejects code-execution schemes', () => {
    expect(() => assertSafeOpenUrl('javascript:alert(1)')).toThrow();
    expect(() => assertSafeOpenUrl('data:text/html,<script>x</script>')).toThrow();
    expect(() => assertSafeOpenUrl('vbscript:x')).toThrow();
    expect(() => assertSafeOpenUrl('file:///c:/Windows/System32/cmd.exe')).toThrow();
  });

  it('rejects empty or absurdly long URLs', () => {
    expect(() => assertSafeOpenUrl('')).toThrow();
    expect(() => assertSafeOpenUrl('http://example.com/' + 'x'.repeat(3000))).toThrow();
  });

  it('rejects non-string input', () => {
    expect(() => assertSafeOpenUrl(undefined as unknown as string)).toThrow();
    expect(() => assertSafeOpenUrl(123 as unknown as string)).toThrow();
    expect(() => assertSafeOpenUrl(null as unknown as string)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// assertSafeInstallPath — requires LOCALAPPDATA to be set so resolution works
// across CI (Linux runners may not have it; we set a fake env in beforeAll).
// ---------------------------------------------------------------------------
describe('assertSafeInstallPath', () => {
  // Use a deterministic root that is the same on all OSes so the test
  // doesn't depend on the CI runner's actual environment.
  const FAKE_LOCAL = process.platform === 'win32'
    ? 'C:\\Users\\Test\\AppData\\Local'
    : '/home/test/.local';

  beforeAll(() => {
    process.env.LOCALAPPDATA = FAKE_LOCAL;
    // Also set USERPROFILE so paths under it pass.
    process.env.USERPROFILE = process.platform === 'win32' ? 'C:\\Users\\Test' : '/home/test';
  });

  it('accepts a path under LOCALAPPDATA', () => {
    const p = path.join(FAKE_LOCAL, 'My App');
    expect(assertSafeInstallPath(p)).toBe(path.resolve(p));
  });

  it('rejects path outside the allowed roots', () => {
    if (process.platform === 'win32') {
      expect(() => assertSafeInstallPath('C:\\Windows\\System32')).toThrow();
    } else {
      expect(() => assertSafeInstallPath('/etc/secret')).toThrow();
    }
  });

  it('rejects traversal that escapes the allowed root', () => {
    // After resolve(), `../../Windows` from LOCALAPPDATA may end up outside.
    const traversal = path.join(FAKE_LOCAL, '..', '..', '..', 'evil');
    expect(() => assertSafeInstallPath(traversal)).toThrow();
  });

  it('accepts apostrophes (D\'Andrea-style profile names)', () => {
    process.env.USERPROFILE = process.platform === 'win32'
      ? "C:\\Users\\D'Andrea"
      : "/home/D'Andrea";
    const p = process.platform === 'win32'
      ? "C:\\Users\\D'Andrea\\AppData\\Local\\App"
      : "/home/D'Andrea/.local/App";
    process.env.LOCALAPPDATA = path.dirname(p);
    expect(() => assertSafeInstallPath(p)).not.toThrow();
  });

  it('rejects backtick (PS escape character)', () => {
    const p = path.join(FAKE_LOCAL, 'App`with`backtick');
    expect(() => assertSafeInstallPath(p)).toThrow(/invalid characters/);
  });

  it('rejects shell metas: ; & | < > ? * "', () => {
    for (const ch of [';', '&', '|', '<', '>', '?', '*', '"']) {
      const p = path.join(FAKE_LOCAL, `bad${ch}name`);
      expect(() => assertSafeInstallPath(p)).toThrow(/invalid characters/);
    }
  });

  it('rejects control characters (NUL, CR, LF)', () => {
    expect(() => assertSafeInstallPath(path.join(FAKE_LOCAL, 'a\x00b'))).toThrow();
    expect(() => assertSafeInstallPath(path.join(FAKE_LOCAL, 'a\rb'))).toThrow();
    expect(() => assertSafeInstallPath(path.join(FAKE_LOCAL, 'a\nb'))).toThrow();
  });

  it('rejects empty / non-string / oversized input', () => {
    expect(() => assertSafeInstallPath('')).toThrow();
    expect(() => assertSafeInstallPath(undefined as unknown as string)).toThrow();
    expect(() => assertSafeInstallPath('x'.repeat(40_000))).toThrow();
  });
});

// ---------------------------------------------------------------------------
// psSingleQuote
// ---------------------------------------------------------------------------
describe('psSingleQuote', () => {
  it('doubles single quotes (PS escape)', () => {
    expect(psSingleQuote("it's")).toBe("it''s");
    expect(psSingleQuote("''")).toBe("''''");
  });

  it('passes everything else through literally', () => {
    expect(psSingleQuote('plain text')).toBe('plain text');
    expect(psSingleQuote('$(calc)')).toBe('$(calc)');
    expect(psSingleQuote('`Get-Process`')).toBe('`Get-Process`');
    expect(psSingleQuote('${env:PATH}')).toBe('${env:PATH}');
    expect(psSingleQuote('"double"')).toBe('"double"');
    expect(psSingleQuote('')).toBe('');
  });

  it('round-trips classic injection payloads safely', () => {
    const evil = "'; Remove-Item -Recurse -Force C:\\ ; '";
    const escaped = psSingleQuote(evil);
    // Wrapping with single quotes must yield a valid single PS literal.
    const wrapped = `'${escaped}'`;
    // After unwrapping (PS would do this) we get back exactly evil.
    const unwrapped = wrapped.slice(1, -1).replace(/''/g, "'");
    expect(unwrapped).toBe(evil);
  });
});

// ---------------------------------------------------------------------------
// compareSemver
// ---------------------------------------------------------------------------
describe('compareSemver', () => {
  it('compares main version triples numerically', () => {
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1);
    expect(compareSemver('1.0.1', '1.0.0')).toBe(1);
    expect(compareSemver('2.0.0', '1.99.99')).toBe(1);
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0', '1.0.0')).toBe(0);   // missing patch == 0
  });

  it('handles a leading "v" prefix', () => {
    expect(compareSemver('v1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('V2.0.0', 'v1.0.0')).toBe(1);
  });

  it('strips +build metadata (semver §10)', () => {
    expect(compareSemver('1.0.0+build.1', '1.0.0+build.999')).toBe(0);
  });

  it('release > prerelease for the same triple', () => {
    expect(compareSemver('1.0.0', '1.0.0-rc.1')).toBe(1);
    expect(compareSemver('1.0.0-rc.1', '1.0.0')).toBe(-1);
  });

  it('compares prerelease ids numerically when both numeric', () => {
    expect(compareSemver('1.0.0-rc.10', '1.0.0-rc.9')).toBe(1);   // ← regression
    expect(compareSemver('1.0.0-rc.9', '1.0.0-rc.10')).toBe(-1);
    expect(compareSemver('1.0.0-rc.2', '1.0.0-rc.10')).toBe(-1);
  });

  it('numeric prerelease id sorts below alphanumeric (semver §11)', () => {
    expect(compareSemver('1.0.0-1', '1.0.0-alpha')).toBe(-1);
    expect(compareSemver('1.0.0-alpha', '1.0.0-1')).toBe(1);
  });

  it('compares alphanumeric prerelease ids lexicographically', () => {
    expect(compareSemver('1.0.0-alpha', '1.0.0-beta')).toBe(-1);
    expect(compareSemver('1.0.0-beta', '1.0.0-rc')).toBe(-1);
  });

  it('shorter prerelease set sorts below longer when leading fields match', () => {
    expect(compareSemver('1.0.0-alpha', '1.0.0-alpha.1')).toBe(-1);
    expect(compareSemver('1.0.0-alpha.1', '1.0.0-alpha')).toBe(1);
  });

  it('handles weird non-numeric main parts without throwing', () => {
    // Falls back to whole-string compare.
    expect(compareSemver('weird', 'weird')).toBe(0);
    expect(['1' as -1 | 0 | 1, '-1' as -1 | 0 | 1]).toBeDefined();
    const r = compareSemver('1.x.0', '1.0.0');
    expect(r === -1 || r === 1).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// sha256OfFile
// ---------------------------------------------------------------------------
describe('sha256OfFile', () => {
  it('returns the lowercase hex SHA-256 of a known input', () => {
    const tmp = path.join(os.tmpdir(), `painda-test-${Date.now()}.txt`);
    fs.writeFileSync(tmp, 'hello world');
    try {
      expect(sha256OfFile(tmp)).toBe(
        'b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9',
      );
    } finally {
      fs.unlinkSync(tmp);
    }
  });
});
