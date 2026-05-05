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
}

const CONFIG_FILE = 'painda.runtime-config.json';

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  const candidates = [
    // Development: monorepo root holds an examples-dev-config.json
    path.resolve(__dirname, '../../examples-dev-config.json'),
    // Production: the CLI injects the file alongside the runtime
    path.resolve(__dirname, '..', CONFIG_FILE),
    path.resolve(__dirname, '../..', CONFIG_FILE),
    // Inside Electron resources dir
    path.resolve(process.resourcesPath || '', CONFIG_FILE),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const raw = fs.readFileSync(p, 'utf-8');
      return JSON.parse(raw) as RuntimeConfig;
    }
  }
  throw new Error(
    `Could not find ${CONFIG_FILE}. ` +
    `Looked in:\n  ${candidates.join('\n  ')}`
  );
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
