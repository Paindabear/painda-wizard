import { existsSync, readFileSync } from 'node:fs';
import { resolve, extname, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createJiti } from 'jiti';
import { parseConfig, type PaindaConfig } from './config.js';

const CONFIG_CANDIDATES = [
  'painda.config.ts',
  'painda.config.mts',
  'painda.config.js',
  'painda.config.mjs',
  'painda.config.json',
];

export interface LoadedConfig {
  config: PaindaConfig;
  /** Absolute path to the config file. */
  configPath: string;
  /** Directory containing the config file (used to resolve relative paths). */
  rootDir: string;
}

/**
 * Locate and load the painda config from `cwd` or an explicit path.
 *
 * Resolution order when `cwd` is given (no explicit path):
 *  painda.config.ts → painda.config.mts → painda.config.js → painda.config.mjs → painda.config.json
 *
 * .ts/.mts files are loaded via on-the-fly tsx-style import (we expect the
 * consumer's project to have tsx or a node loader available; see CLI).
 */
export async function loadConfig(cwdOrPath: string): Promise<LoadedConfig> {
  let configPath: string | null = null;

  const stat = existsSync(cwdOrPath);
  if (stat && /painda\.config\.(ts|mts|js|mjs|json)$/.test(cwdOrPath)) {
    configPath = resolve(cwdOrPath);
  } else {
    for (const candidate of CONFIG_CANDIDATES) {
      const candidatePath = resolve(cwdOrPath, candidate);
      if (existsSync(candidatePath)) {
        configPath = candidatePath;
        break;
      }
    }
  }

  if (!configPath) {
    throw new Error(
      `No painda config found in ${cwdOrPath}. ` +
      `Run \`npx painda init\` to create one, or pass --config <path>.`
    );
  }

  const ext = extname(configPath);
  let raw: unknown;

  if (ext === '.json') {
    raw = JSON.parse(readFileSync(configPath, 'utf-8'));
  } else if (ext === '.ts' || ext === '.mts') {
    // Use jiti to transpile + load TypeScript configs on the fly.
    // This is the same approach Nuxt, Tailwind v4, and Vitest use.
    const jiti = createJiti(import.meta.url, {
      interopDefault: true,
      moduleCache: false,
    });
    raw = await jiti.import(configPath, { default: true });
  } else {
    // .js / .mjs — plain dynamic import
    const url = pathToFileURL(configPath).href;
    const mod = await import(url);
    raw = mod.default ?? mod;
  }

  const config = parseConfig(raw);
  return { config, configPath, rootDir: dirname(configPath) };
}
