import * as path from 'path';
import * as crypto from 'crypto';
import * as fs from 'fs';

/**
 * Validate a URL passed from the renderer before handing it to
 * `shell.openExternal`. Rejects non-http(s) schemes (`javascript:`,
 * `file:`, `vbscript:`, `data:` etc.) which can be used to execute
 * code or read local files.
 */
export function assertSafeOpenUrl(url: unknown): string {
  if (typeof url !== 'string' || url.length === 0 || url.length > 2048) {
    throw new Error('invalid url');
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('invalid url');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`url protocol not allowed: ${parsed.protocol}`);
  }
  return parsed.toString();
}

/**
 * Roots under which the wizard is allowed to install. Any resolved
 * install path must be a sub-path of one of these. This blocks
 * `..` traversal attempts that would let a renderer write into
 * `C:\Windows` or similar.
 */
function allowedInstallRoots(): string[] {
  const roots = [
    process.env.LOCALAPPDATA,
    process.env.APPDATA,
    process.env.PROGRAMFILES,
    process.env['PROGRAMFILES(X86)'],
    process.env.PROGRAMDATA,
    process.env.USERPROFILE,
  ];
  return roots
    .filter((r): r is string => typeof r === 'string' && r.length > 0)
    .map((r) => path.resolve(r));
}

/**
 * Verify the given install path resolves under one of the allowed
 * roots. Throws on traversal attempts or paths outside the allowed
 * set. The path is *not* required to exist yet.
 */
export function assertSafeInstallPath(p: unknown): string {
  if (typeof p !== 'string' || p.length === 0 || p.length > 32_767) {
    throw new Error('invalid install path');
  }
  // Reject Windows-invalid path chars, shell/PS metas, and chars that
  // would break a quoted command line written into the registry.
  // Backtick is PowerShell's escape character; control chars (incl.
  // CR/LF/NUL) are rejected because NTFS forbids them anyway.
  if (/["'`<>|?*;&\x00-\x1f]/.test(p)) {
    throw new Error('install path contains invalid characters');
  }
  const resolved = path.resolve(p);
  const roots = allowedInstallRoots();
  const norm = resolved.toLowerCase();
  const ok = roots.some((root) => {
    const r = root.toLowerCase();
    return norm === r || norm.startsWith(r + path.sep.toLowerCase());
  });
  if (!ok) {
    throw new Error(`install path is not under an allowed root: ${resolved}`);
  }
  return resolved;
}

/**
 * Escape a string for embedding inside a PowerShell single-quoted
 * literal. PS doubles a single quote to escape it: `it's` → `'it''s'`.
 * Use together with single-quoted PS string literals.
 */
export function psSingleQuote(s: string): string {
  return s.replace(/'/g, "''");
}

/**
 * Compute the SHA-256 digest of a file as a lowercase hex string.
 * Used to verify the uninstall script has not been replaced between
 * install and uninstall.
 */
export function sha256OfFile(p: string): string {
  const data = fs.readFileSync(p);
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Compare two semver-ish strings. Returns -1/0/1 for a<b, a==b, a>b.
 * Pulls just enough of semver to gate downgrades:
 *   - numeric major.minor.patch compare
 *   - any version *without* a prerelease suffix sorts higher than
 *     one *with* the same main triple (per semver)
 *   - prerelease tags are compared lexicographically, which is good
 *     enough for "alpha < beta < rc" but won't get the rare numeric
 *     prerelease-id case right
 *
 * Non-numeric main parts fall back to whole-string compare so the
 * function never throws on weird inputs from the wild.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const parse = (v: string) => {
    const [main = '', pre = ''] = v.split('-', 2);
    return { main: main.split('.').map((n) => Number(n)), pre };
  };
  const A = parse(a);
  const B = parse(b);
  const len = Math.max(A.main.length, B.main.length);
  for (let i = 0; i < len; i++) {
    const ai = A.main[i] ?? 0;
    const bi = B.main[i] ?? 0;
    if (Number.isNaN(ai) || Number.isNaN(bi)) {
      return a < b ? -1 : a > b ? 1 : 0;
    }
    if (ai < bi) return -1;
    if (ai > bi) return 1;
  }
  if (A.pre === '' && B.pre === '') return 0;
  if (A.pre === '') return 1;
  if (B.pre === '') return -1;
  return A.pre < B.pre ? -1 : A.pre > B.pre ? 1 : 0;
}
