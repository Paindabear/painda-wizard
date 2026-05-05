// Mirrors RuntimeConfig from electron/config.ts (kept in sync manually for now)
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

// Mirror of InstallProgress from electron/installer/run.ts (renderer
// can't share a tsconfig with electron/, so this is kept in sync by
// hand). If you add a phase, update both.
export interface InstallProgressEvent {
  phase: 'extract' | 'shortcuts' | 'registry' | 'finalize' | 'done' | 'error';
  percent: number;
  message?: string;
  error?: string;
}

export interface InstallResult {
  success: boolean;
  installPath: string;
  exePath: string;
  error?: string;
}

export type Step = 'welcome' | 'license' | 'privacy' | 'options' | 'maintenance' | 'progress' | 'update' | 'finish';

declare global {
  interface Window {
    paindaAPI: {
      getConfig: () => Promise<RuntimeConfig>;
      readAsset: (name: 'license' | 'privacy') => Promise<string>;
      getLaunchMode: () => Promise<{ mode: 'install' | 'update'; updatePath: string | null; allowDowngrade: boolean }>;
      checkUpdateVersion: () => Promise<
        | { ok: true;  installed: string | null; target: string; isDowngrade?: boolean; overrideAllowed?: boolean }
        | { ok: false; installed: string;        target: string; isDowngrade: true;     overrideAllowed: boolean }
      >;
      readLogoDataUrl: () => Promise<string | null>;
      resolveInstallPath: (p: string) => Promise<string>;
      checkInstalled: (installPath: string) => Promise<{ installed: boolean; exeExists: boolean }>;
      uninstall: (installPath: string) => Promise<{ success: boolean; error?: string }>;
      chooseInstallPath: (defaultPath: string) => Promise<string | null>;
      install: (opts: { installPath: string; shortcuts: { desktop: boolean; startMenu: boolean } }) => Promise<InstallResult>;
      launchApp: (exePath: string) => Promise<void>;
      openUrl: (url: string) => Promise<void>;
      cancel: () => Promise<void>;
      minimize: () => Promise<void>;
      close: () => Promise<void>;
      onProgress: (cb: (p: InstallProgressEvent) => void) => () => void;
    };
  }
}
