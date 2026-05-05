#!/usr/bin/env node
/**
 * Reads the version from the monorepo root package.json and writes it
 * to packages/wizard and packages/runtime — single source of truth.
 *
 * Usage:
 *   node scripts/sync-versions.mjs [newVersion]
 *
 * If newVersion is omitted, the current root version is propagated.
 * If provided, the root version is updated first.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function readJson(p) {
  return JSON.parse(readFileSync(p, 'utf-8'));
}
function writeJson(p, obj) {
  writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf-8');
}

const rootPkgPath = resolve(root, 'package.json');
const rootPkg = readJson(rootPkgPath);

const newVersion = process.argv[2];
if (newVersion) {
  rootPkg.version = newVersion;
  writeJson(rootPkgPath, rootPkg);
  console.log(`root: ${newVersion}`);
}

const version = rootPkg.version;
const targets = [
  resolve(root, 'packages/wizard/package.json'),
  resolve(root, 'packages/runtime/package.json'),
];

for (const p of targets) {
  const pkg = readJson(p);
  pkg.version = version;
  writeJson(p, pkg);
  console.log(`  ${pkg.name} → ${version}`);
}

console.log(`\nAll packages synced to v${version}`);
