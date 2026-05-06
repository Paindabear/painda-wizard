import { describe, it, expect } from 'vitest';
import { parseCsvRow } from './running-app';

describe('parseCsvRow', () => {
  it('parses tasklist /FO CSV /NH rows', () => {
    const row = '"MyApp.exe","12345","Console","1","45,236 K"';
    expect(parseCsvRow(row)).toEqual([
      'MyApp.exe',
      '12345',
      'Console',
      '1',
      '45,236 K', // commas inside quotes don't split
    ]);
  });

  it('handles double-quote escape ("")', () => {
    const row = '"app ""name"".exe","42","Console","1","12 K"';
    const out = parseCsvRow(row);
    expect(out[0]).toBe('app "name".exe');
    expect(out[1]).toBe('42');
  });

  it('returns empty fields for trailing commas', () => {
    expect(parseCsvRow('"a","b",,')).toEqual(['a', 'b', '', '']);
  });

  it('handles fully unquoted rows', () => {
    expect(parseCsvRow('a,b,c')).toEqual(['a', 'b', 'c']);
  });

  it('handles empty input', () => {
    expect(parseCsvRow('')).toEqual(['']);
  });
});
