#!/usr/bin/env node
/**
 * Copies the built runtime artifacts into packages/wizard/bundled-runtime/
 * so the wizard npm package is fully self-contained.
 *
 * Run after `npm run build -w @painda/wizard-runtime`:
 *   node packages/runtime/scripts/copy-to-wizard.mjs
 */
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here        = dirname(fileURLToPath(import.meta.url));
const runtimeRoot = resolve(here, '..');
const wizardRoot  = resolve(here, '../..', 'wizard');
const dest        = resolve(wizardRoot, 'bundled-runtime');

const runtimeDist = resolve(runtimeRoot, 'dist');
if (!existsSync(runtimeDist)) {
  console.error('ERROR: runtime/dist not found. Run `npm run build -w @painda/wizard-runtime` first.');
  process.exit(1);
}

// Clean previous bundle
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });

// Copy dist/ (electron main + renderer bundle)
cpSync(runtimeDist, resolve(dest, 'dist'), { recursive: true });

// Copy a trimmed package.json (electron-builder reads it for the "app" dir)
const pkg = JSON.parse(readFileSync(resolve(runtimeRoot, 'package.json'), 'utf-8'));
const trimmed = {
  name:         pkg.name,
  version:      pkg.version,
  description:  pkg.description,
  type:         pkg.type,
  main:         pkg.main,
  dependencies: pkg.dependencies ?? {},
};
writeFileSync(resolve(dest, 'package.json'), JSON.stringify(trimmed, null, 2) + '\n', 'utf-8');

const sizeMb = dirSizeMb(runtimeDist).toFixed(1);
console.log(`painda: runtime bundled into wizard/bundled-runtime/ (${sizeMb} MB)`);

function dirSizeMb(dir) {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    try {
      const s = statSync(cur);
      if (s.isDirectory()) {
        for (const entry of readdirSync(cur)) stack.push(resolve(cur, entry));
      } else {
        total += s.size;
      }
    } catch { /* ignore permission errors */ }
  }
  return total / 1024 / 1024;
}
