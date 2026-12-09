#!/usr/bin/env node
/**
 * Builds the Go native helper.
 *
 *   node scripts/build-native.mjs
 *
 * If `native/cmd/painda-helper` exists it is compiled to
 * `native/dist/painda-helper.exe`. Otherwise only the library packages
 * are compiled (the current state of native/). Extra arguments are
 * passed to `go build`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nativeRoot = resolve(root, 'native');

const go = process.platform === 'win32' ? 'go.exe' : 'go';
const probe = spawnSync(go, ['version'], { encoding: 'utf-8' });
if (probe.status !== 0) {
  console.error('build-native: Go toolchain not found on PATH.');
  console.error(probe.stderr || probe.error?.message || '');
  process.exit(1);
}
console.log(`build-native: ${probe.stdout.trim()}`);

const hasCmd = existsSync(resolve(nativeRoot, 'cmd', 'painda-helper'));
const args = hasCmd
  ? ['build', '-trimpath', '-o', resolve(nativeRoot, 'dist', 'painda-helper.exe'), './cmd/painda-helper']
  : ['build', './...'];

if (hasCmd) mkdirSync(resolve(nativeRoot, 'dist'), { recursive: true });
console.log(`build-native: go ${args.join(' ')}`);

const result = spawnSync(go, args, { cwd: nativeRoot, stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);

console.log(
  hasCmd
    ? 'build-native: native/dist/painda-helper.exe'
    : 'build-native: library packages compiled (no cmd/painda-helper yet)',
);
