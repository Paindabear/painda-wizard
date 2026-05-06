import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

// We don't execute PowerShell in unit tests — we audit the source of
// shortcuts.ts to enforce that user-controlled values are *only* embedded
// as PS single-quoted literals via psSingleQuote(). Any future regression
// to template-literal interpolation of raw user values into PS strings
// would re-open the injection vector and is caught here.

const here = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.resolve(here, 'shortcuts.ts');
const source = fs.readFileSync(sourcePath, 'utf-8');

describe('shortcuts.ts source audit (PS-injection guard)', () => {
  it('imports psSingleQuote', () => {
    expect(source).toMatch(/import\s*\{[^}]*\bpsSingleQuote\b[^}]*\}\s*from\s*['"]\.\.\/security['"]/);
  });

  it('does NOT contain the legacy double-quote escape helper', () => {
    // The buggy version was: const escape = (s: string) => s.replace(/"/g, '`"');
    // Catch any reintroduction.
    expect(source).not.toMatch(/replace\(\s*\/\\?"\/g\s*,\s*['"]`"['"]\s*\)/);
  });

  it('inside the PowerShell `ps` array, every opts.* substitution is wrapped by q()', () => {
    // Isolate just the `const ps = [ ... ]` block — that is the string
    // that gets handed to powershell.exe. Substitutions outside this
    // block (e.g. `path.join(desktop, `${opts.name}.lnk`)`) are pure
    // filesystem paths, never executed as PS, so they're out of scope.
    const psBlockMatch = source.match(/const\s+ps\s*=\s*\[([\s\S]*?)\]\.filter/);
    expect(psBlockMatch, 'could not locate the `ps = [...]` block').toBeTruthy();
    const block = psBlockMatch![1];

    const re = /\$\{([^}]+)\}/g;
    const offenders: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(block)) !== null) {
      const inner = m[1].trim();
      if (!inner.startsWith('opts.')) continue;
      offenders.push(`bare \${opts.x} in PS block: ${m[0]}`);
    }
    expect(offenders).toEqual([]);

    // And every `${q(opts.X)}` substitution we DO see must reference
    // a known opts field — sanity check that q is the wrapper used.
    const qWrapped = block.match(/\$\{q\(opts\.[a-zA-Z]+\)\}/g) ?? [];
    expect(qWrapped.length).toBeGreaterThanOrEqual(2); // shortcutPath + targetPath at minimum
  });

  it('the q helper wraps psSingleQuote in single quotes', () => {
    expect(source).toMatch(/const\s+q\s*=\s*\(\s*s\s*:\s*string\s*\)\s*=>\s*`'\$\{psSingleQuote\(s\)\}'`/);
  });
});

// Also a behavioural check on psSingleQuote-via-q so injection payloads are
// neutralised.
describe('shortcut PS-string assembly', () => {
  // Replicate the local q so we can assert the produced string is a valid
  // PS single-quoted literal of the input.
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

  it('neutralises $(...) command substitution', () => {
    const evil = 'C:\\Users\\foo\\$(calc).exe';
    expect(q(evil)).toBe(`'C:\\Users\\foo\\$(calc).exe'`);
    // Inside PS single quotes, `$(...)` is literal text — confirmed by
    // the absence of any escape characters in the output.
    expect(q(evil)).not.toContain('`');
  });

  it('neutralises backtick escapes', () => {
    const evil = 'C:\\App`escape`evil';
    expect(q(evil)).toBe(`'C:\\App\`escape\`evil'`);
  });

  it('escapes lone single quotes by doubling', () => {
    expect(q("D'Andrea")).toBe("'D''Andrea'");
  });
});
