import * as fs from 'fs';
import * as path from 'path';

/**
 * Subset of the painda config that the runtime needs.
 * The CLI writes the full config to `painda.runtime-config.json` at the
 * runtime root; we read it here.
 */
export interface RuntimeConfig {
  app: {
    id: string;
    name: string;
    version: string;
    publisher: string;
    publisherUrl?: string;
    tagline?: string;
  };
  branding: {
    primaryColor: string;
    accentColor?: string;
    logo?: string;
    backgroundImage?: string;
    fontFamily?: string;
    theme: 'light' | 'dark' | 'auto';
  };
  pages: {
    welcome: { enabled: boolean; title?: string; subtitle?: string; body?: string };
    license?: { enabled: boolean; file: string; mustScroll: boolean };
    privacy?: { enabled: boolean; file: string };
    options: {
      enabled: boolean;
      allowChangeInstallPath: boolean;
      defaultPath: string;
      installMode: 'per-user' | 'per-machine';
      desktopShortcut: boolean;
      startMenuShortcut: boolean;
      launchOnStartup: boolean;
    };
    finish: {
      runApp: boolean;
      links?: { label: string; url: string }[];
    };
  };
  payload: { from: string; executable: string };
  output: { dir: string; filename: string; arch: string };
  hooks?: {
    /** Filename inside resources/hooks/ — pre-install PS script. */
    preInstall?: string;
    /** Filename inside resources/hooks/ — post-install PS script. */
    postInstall?: string;
  };
}

const CONFIG_FILE = 'painda.runtime-config.json';
const IS_DEV = process.env.PAINDA_DEV === '1';

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  // In production we ONLY trust the file the CLI injected next to the
  // runtime (or in Electron's resources/). The dev-only example config
  // lives in the monorepo root and must never win in a packaged build —
  // if it accidentally got bundled it would silently override the real
  // consumer config.
  const candidates = IS_DEV
    ? [
        // Development: monorepo root holds an examples-dev-config.json
        path.resolve(__dirname, '../../examples-dev-config.json'),
        path.resolve(__dirname, '..', CONFIG_FILE),
        path.resolve(__dirname, '../..', CONFIG_FILE),
        path.resolve(process.resourcesPath || '', CONFIG_FILE),
      ]
    : [
        // Production: only these locations are trusted.
        path.resolve(__dirname, '..', CONFIG_FILE),
        path.resolve(__dirname, '../..', CONFIG_FILE),
        path.resolve(process.resourcesPath || '', CONFIG_FILE),
      ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const raw = fs.readFileSync(p, 'utf-8');
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch (e) {
        throw new Error(`${CONFIG_FILE} at ${p} is not valid JSON: ${(e as Error).message}`);
      }
      validateRuntimeConfig(parsed, p);
      return parsed as RuntimeConfig;
    }
  }
  throw new Error(
    `Could not find ${CONFIG_FILE}. ` +
    `Looked in:\n  ${candidates.join('\n  ')}`
  );
}

/**
 * Throw a descriptive error if the loaded JSON does not match the
 * RuntimeConfig shape. We intentionally don't pull in zod here — the
 * runtime config is produced by our own CLI, so a hand-rolled check
 * keeps the bundle small while still catching truncation, version
 * skew, and the "everything fails on page X" mode the cast hid.
 */
function validateRuntimeConfig(value: unknown, source: string): asserts value is RuntimeConfig {
  const fail = (msg: string): never => {
    throw new Error(`Invalid ${CONFIG_FILE} at ${source}: ${msg}`);
  };
  if (!value || typeof value !== 'object') fail('expected object at root');
  const v = value as Record<string, unknown>;

  const requireObj = (key: string): Record<string, unknown> => {
    const o = v[key];
    if (!o || typeof o !== 'object') fail(`missing or non-object: ${key}`);
    return o as Record<string, unknown>;
  };
  const requireStr = (obj: Record<string, unknown>, path: string, key: string): void => {
    if (typeof obj[key] !== 'string' || (obj[key] as string).length === 0) {
      fail(`${path}.${key} must be a non-empty string`);
    }
  };

  const app = requireObj('app');
  requireStr(app, 'app', 'id');
  requireStr(app, 'app', 'name');
  requireStr(app, 'app', 'version');
  requireStr(app, 'app', 'publisher');

  const branding = requireObj('branding');
  requireStr(branding, 'branding', 'primaryColor');
  if (!['light', 'dark', 'auto'].includes(branding.theme as string)) {
    fail('branding.theme must be one of "light" | "dark" | "auto"');
  }

  const pages = requireObj('pages');
  // pages.options/welcome/finish are required; license/privacy are optional.
  if (!pages.options || typeof pages.options !== 'object') {
    fail('pages.options is required');
  }
  if (!pages.welcome || typeof pages.welcome !== 'object') {
    fail('pages.welcome is required');
  }
  if (!pages.finish || typeof pages.finish !== 'object') {
    fail('pages.finish is required');
  }

  const payload = requireObj('payload');
  requireStr(payload, 'payload', 'from');
  requireStr(payload, 'payload', 'executable');
}

/** Resolve install-path tokens like ${LOCALAPPDATA} and ${appId}. */
export function resolveInstallPath(template: string, appId: string, appName: string): string {
  const env = process.env;
  return template
    .replace(/\$\{LOCALAPPDATA\}/g, env.LOCALAPPDATA || '')
    .replace(/\$\{PROGRAMFILES\}/g, env.PROGRAMFILES || '')
    .replace(/\$\{appId\}/g, appId)
    .replace(/\$\{appName\}/g, appName)
    .replace(/\\/g, '/');
}
