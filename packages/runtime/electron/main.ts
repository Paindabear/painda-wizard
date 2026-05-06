import { app, BrowserWindow, ipcMain, dialog, shell, protocol } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { runInstall, type InstallProgress } from './installer/run';
import { loadRuntimeConfig, type RuntimeConfig } from './config';
import { assertSafeOpenUrl, assertSafeInstallPath, sha256OfFile, compareSemver } from './security';
import { getInstalledVersion, getInstalledLocation } from './installer/registry';
import { InstallLogger } from './logger';
import { isAppRunning, killAppGracefully } from './installer/running-app';

const IS_DEV  = process.env.PAINDA_DEV === '1';
const IS_UPDATE = process.argv.includes('--painda-update');
const ALLOW_DOWNGRADE = process.argv.includes('--painda-allow-downgrade');
const UPDATE_PATH = (() => {
  const i = process.argv.indexOf('--install-path');
  return i >= 0 ? process.argv[i + 1] ?? null : null;
})();

// ---------------------------------------------------------------------------
// Silent / unattended install (NSIS-compatible flags so deployment
// tools that already drive NSIS installers — SCCM, Intune, Chocolatey,
// winget — work out of the box).
//
//   /S, -s, --silent       → no UI, no prompts. Implies acceptance of
//                            license/privacy. Progress as JSON-Lines on stdout.
//   /D=PATH                → override install directory (NSIS convention,
//                            no quotes around PATH).
//   --install-path=PATH    → same as /D=, friendlier for Unix-style invocation.
// ---------------------------------------------------------------------------
const SILENT = process.argv.some(
  (a) => a === '/S' || a === '/s' || a === '-s' || a === '--silent',
);
const SILENT_PATH = (() => {
  const arg = process.argv.find(
    (a) => a.startsWith('/D=') || a.startsWith('--install-path='),
  );
  if (!arg) return null;
  return arg.replace(/^(\/D=|--install-path=)/, '') || null;
})();

let mainWindow: BrowserWindow | null = null;
let runtimeConfig: RuntimeConfig | null = null;
let logger: InstallLogger | null = null;
/** Active install's cancel controller — set during runInstall, cleared after. */
let installController: AbortController | null = null;
/**
 * Most recent install outcome → mapped to MSI exit code when the
 * wizard quits. Defaults to 0 (success); install handler updates it.
 * Constants `EXIT_*` are declared below.
 */
let lastExitCode = 0;

// ---------------------------------------------------------------------------
// brand:// protocol — serves logo / background from resources/assets
// Must be registered synchronously before app is ready.
// ---------------------------------------------------------------------------
protocol.registerSchemesAsPrivileged([
  { scheme: 'brand', privileges: { secure: true, standard: true, supportFetchAPI: true } },
]);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 720,
    height: 520,
    minWidth: 720,
    minHeight: 520,
    maxWidth: 720,
    maxHeight: 520,
    resizable: false,
    fullscreenable: false,
    maximizable: false,
    frame: false,
    transparent: false,
    backgroundColor: '#0a0a0a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
    show: false,
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  if (IS_DEV) {
    mainWindow.loadURL('http://localhost:5174');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

function registerIpc() {
  ipcMain.handle('painda:get-config', async () => {
    if (!runtimeConfig) {
      runtimeConfig = await loadRuntimeConfig();
    }
    return runtimeConfig;
  });

  ipcMain.handle('painda:read-asset', async (_, name: 'license' | 'privacy') => {
    const assetsDir = IS_DEV
      ? path.resolve(__dirname, '../../examples-dev-assets')
      : path.resolve(process.resourcesPath, 'assets');
    const candidates = [`${name}.txt`, `${name}.md`];
    for (const c of candidates) {
      const p = path.join(assetsDir, c);
      if (fs.existsSync(p)) return fs.readFileSync(p, 'utf-8');
    }
    return '';
  });

  ipcMain.handle('painda:get-launch-mode', async () => {
    // Update mode: prefer the explicit --install-path arg, fall back to
    // the InstallLocation we wrote to the registry on the original
    // install. This handles auto-updater hooks that forget the flag.
    let updatePath = UPDATE_PATH;
    if (IS_UPDATE && !updatePath) {
      if (!runtimeConfig) {
        try { runtimeConfig = await loadRuntimeConfig(); } catch { /* ignore */ }
      }
      if (runtimeConfig) {
        updatePath = (await getInstalledLocation(runtimeConfig.app.id)) ?? null;
      }
    }
    return {
      mode: IS_UPDATE ? 'update' : 'install',
      updatePath,
      allowDowngrade: ALLOW_DOWNGRADE,
    };
  });

  ipcMain.handle('painda:check-update-version', async () => {
    if (!runtimeConfig) runtimeConfig = await loadRuntimeConfig();
    const installed = await getInstalledVersion(runtimeConfig.app.id);
    if (!installed) {
      // First install via update mode (or registry was wiped) — let it proceed.
      return { ok: true as const, installed: null, target: runtimeConfig.app.version };
    }
    const cmp = compareSemver(runtimeConfig.app.version, installed);
    return {
      ok: cmp >= 0 || ALLOW_DOWNGRADE,
      installed,
      target: runtimeConfig.app.version,
      isDowngrade: cmp < 0,
      overrideAllowed: ALLOW_DOWNGRADE,
    };
  });

  ipcMain.handle('painda:read-logo', async () => {
    const dir = IS_DEV
      ? path.resolve(__dirname, '../../examples-dev-assets')
      : path.resolve(process.resourcesPath, 'assets');
    for (const ext of ['png', 'jpg', 'jpeg', 'svg', 'webp']) {
      const file = path.join(dir, `logo.${ext}`);
      if (fs.existsSync(file)) {
        const data = fs.readFileSync(file);
        const mime = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
        return `data:${mime};base64,${data.toString('base64')}`;
      }
    }
    return null;
  });

  ipcMain.handle('painda:choose-install-path', async (_, defaultPath: string) => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose install location',
      defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return result.filePaths[0];
  });

  const resolvePathTokens = (p: string): string =>
    p
      .replace(/\$\{PROGRAMFILES\}/g, process.env.PROGRAMFILES || 'C:\\Program Files')
      .replace(/\$\{LOCALAPPDATA\}/g,  process.env.LOCALAPPDATA  || '')
      .replace(/\$\{appId\}/g,         runtimeConfig?.app.id     || '')
      .replace(/\$\{appName\}/g,       runtimeConfig?.app.name   || '');

  ipcMain.handle('painda:resolve-path', (_,  p: string) => resolvePathTokens(p));

  // ---- Running-app detection (R1) ----
  // Both handlers tolerate the runtime config not being loaded yet so
  // the renderer can call them at any point in the wizard flow.
  ipcMain.handle('painda:check-app-running', async () => {
    if (!runtimeConfig) {
      try { runtimeConfig = await loadRuntimeConfig(); } catch { return { running: false, pids: [] }; }
    }
    return isAppRunning(runtimeConfig.payload.executable);
  });
  ipcMain.handle('painda:close-app', async (_, opts?: { timeoutMs?: number }) => {
    if (!runtimeConfig) {
      try { runtimeConfig = await loadRuntimeConfig(); } catch { return { killed: false, method: 'noop', remainingPids: [] }; }
    }
    return killAppGracefully(runtimeConfig.payload.executable, opts?.timeoutMs ?? 5000);
  });

  ipcMain.handle('painda:install', async (event, opts: { installPath: string; shortcuts: { desktop: boolean; startMenu: boolean } }) => {
    if (!runtimeConfig) runtimeConfig = await loadRuntimeConfig();
    if (!logger) logger = new InstallLogger(runtimeConfig.app.id);
    const send = (p: InstallProgress) => event.sender.send('painda:install-progress', p);
    const safePath = assertSafeInstallPath(resolvePathTokens(opts.installPath));
    logger.info('install start', { installPath: safePath, shortcuts: opts.shortcuts });
    // Fresh AbortController per install — cancel-install IPC fires it.
    installController = new AbortController();
    try {
      const result = await runInstall({
        ...opts,
        installPath: safePath,
        config: runtimeConfig,
        onProgress: send,
        logger,
        signal: installController.signal,
      });
      if (result.success) {
        logger.info('install success', { exePath: result.exePath });
        lastExitCode = EXIT_SUCCESS;
        // Move the logfile into the install dir so support has one place to look.
        const moved = await logger.relocateInto(safePath);
        if (moved) logger.info('log relocated', { path: moved });
      } else if (result.cancelled) {
        logger.info('install cancelled by user');
        lastExitCode = EXIT_USER_CANCELLED;
      } else {
        logger.error('install failed', { error: result.error });
        lastExitCode = EXIT_FATAL;
      }
      return result;
    } finally {
      installController = null;
    }
  });

  ipcMain.handle('painda:cancel-install', () => {
    if (installController && !installController.signal.aborted) {
      installController.abort();
      return { aborted: true };
    }
    return { aborted: false };
  });

  ipcMain.handle('painda:get-log-path', () => logger?.path ?? null);
  ipcMain.handle('painda:get-log-tail', () => logger?.tail() ?? []);

  ipcMain.handle('painda:launch-app', async (_, exePath: string) => {
    await shell.openPath(exePath);
  });

  ipcMain.handle('painda:open-url', async (_, url: string) => {
    await shell.openExternal(assertSafeOpenUrl(url));
  });

  ipcMain.handle('painda:check-installed', async (_, installPath: string) => {
    let resolvedPath: string;
    try {
      resolvedPath = assertSafeInstallPath(resolvePathTokens(installPath));
    } catch {
      return { installed: false, exeExists: false, resolvedPath: '' };
    }
    const installed = fs.existsSync(resolvedPath);
    const exeExists = installed && runtimeConfig
      ? fs.existsSync(path.join(resolvedPath, runtimeConfig.payload.executable))
      : false;
    return { installed, exeExists, resolvedPath };
  });

  ipcMain.handle('painda:uninstall', async (_, installPath: string) => {
    try {
      const safePath = assertSafeInstallPath(installPath);
      const script = path.join(safePath, 'uninstall.ps1');
      if (fs.existsSync(script)) {
        // Verify the script hasn't been replaced since install. The
        // expected hash is written into a sidecar `.sha256` file at
        // install time. If the file or hash is missing, refuse to run
        // the script and fall back to a plain directory delete.
        const hashFile = script + '.sha256';
        if (!fs.existsSync(hashFile)) {
          throw new Error('uninstall script hash sidecar missing — refusing to run');
        }
        const expected = fs.readFileSync(hashFile, 'utf-8').trim().toLowerCase();
        const actual = sha256OfFile(script);
        if (expected !== actual) {
          throw new Error('uninstall script hash mismatch — refusing to run');
        }
        const { execFile } = await import('child_process');
        const { promisify } = await import('util');
        const exec = promisify(execFile);
        await exec('powershell.exe', [
          '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
          '-File', script, '-Silent',
        ], { windowsHide: true });
      } else {
        // No script — just remove the directory directly
        await fs.promises.rm(safePath, { recursive: true, force: true });
      }
      return { success: true };
    } catch (e) {
      return { success: false, error: (e as Error).message };
    }
  });

  /**
   * The Welcome / Finish "Beenden" buttons. We track the last known
   * install outcome so we can map it to the right MSI exit code. If
   * an install never ran (user closed the wizard before doing
   * anything), exit code is 0 — there's nothing to report as failure.
   */
  ipcMain.handle('painda:cancel', () => {
    app.exit(lastExitCode);
  });

  ipcMain.handle('painda:minimize', () => mainWindow?.minimize());
  ipcMain.handle('painda:close', () => mainWindow?.close());
}

// MSI-style exit codes (Windows installer conventions). SCCM, Intune,
// Chocolatey, winget all read these. `app.quit()` can swallow the
// process exit code on macOS-derived Electron pipelines, so we use
// app.exit(N) which is hard but unambiguous.
//
// Reference: https://learn.microsoft.com/en-us/windows/win32/msi/error-codes
export const EXIT_SUCCESS         = 0;
export const EXIT_USER_CANCELLED  = 1602;
export const EXIT_FATAL           = 1603;
export const EXIT_ALREADY_RUNNING = 1618;
export const EXIT_REBOOT_REQUIRED = 3010;

// Refuse to start a second wizard against the same install — two
// concurrent runs race on registry writes and copy-overwrites and
// leave the user with corrupt state. If a second copy is launched,
// focus the existing window and exit with the MSI "another install
// in progress" code so calling tools (SCCM/winget) report it correctly.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.exit(EXIT_ALREADY_RUNNING);
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(async () => {
  // Serve branding assets (logo, background) from resources/assets via brand:// protocol
  const assetsDir = IS_DEV
    ? path.resolve(__dirname, '../../examples-dev-assets')
    : path.resolve(process.resourcesPath, 'assets');

  protocol.handle('brand', (request) => {
    // brand://logo       →  assets/logo.{png,jpg,svg,...}
    // brand://background →  assets/background.{...}
    const name = new URL(request.url).hostname; // e.g. "logo"

    const MIME: Record<string, string | undefined> = {
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
      svg: 'image/svg+xml', webp: 'image/webp', ico: 'image/x-icon',
    };

    for (const ext of Object.keys(MIME)) {
      const candidate = path.join(assetsDir, `${name}.${ext}`);
      if (fs.existsSync(candidate)) {
        try {
          const data = fs.readFileSync(candidate);
          const ct = MIME[ext] ?? 'application/octet-stream';
          return new Response(data, {
            status: 200,
            headers: { 'Content-Type': ct },
          });
        } catch {
          return new Response('Read error', { status: 500 });
        }
      }
    }
    return new Response('Not found', { status: 404 });
  });

  registerIpc();
  try {
    runtimeConfig = await loadRuntimeConfig();
  } catch (e) {
    if (SILENT) {
      // No UI in silent mode — print to stderr and exit fatal.
      process.stderr.write(`painda: failed to load runtime config: ${(e as Error).message}\n`);
      app.exit(EXIT_FATAL);
      return;
    }
    dialog.showErrorBox('painda-wizard', `Failed to load runtime config:\n${(e as Error).message}`);
    app.exit(EXIT_FATAL);
    return;
  }

  if (SILENT) {
    await runHeadlessSilent();
    return;
  }

  createWindow();
});

app.on('window-all-closed', () => app.exit(lastExitCode));

/**
 * Headless install entry point used when the installer is launched
 * with /S (NSIS-compatible silent flag). No window is created; progress
 * events are emitted as JSON-Lines on stdout for tooling to parse.
 *
 * The user is presumed to have read and accepted any licence/privacy
 * pages — that's the contract for unattended deployment.
 */
async function runHeadlessSilent(): Promise<void> {
  if (!runtimeConfig) {
    process.stderr.write('painda: runtime config not loaded in silent mode\n');
    app.exit(EXIT_FATAL);
    return;
  }
  const cfg = runtimeConfig;

  // Resolve the install path: either /D= override or the configured default.
  const requestedPath = SILENT_PATH ?? resolvePathTokensWith(cfg, cfg.pages.options.defaultPath);
  let safePath: string;
  try {
    safePath = assertSafeInstallPath(requestedPath);
  } catch (e) {
    process.stderr.write(`painda: invalid install path "${requestedPath}": ${(e as Error).message}\n`);
    app.exit(EXIT_FATAL);
    return;
  }

  // If the target app is currently running, taskkill it before extracting.
  // Silent installs MUST NOT block on user interaction, so we go straight
  // to graceful kill (no prompt) → 5 s timeout → force kill.
  const initial = await isAppRunning(cfg.payload.executable);
  if (initial.running) {
    process.stdout.write(JSON.stringify({ phase: 'extract', percent: 0, message: 'closing running app' }) + '\n');
    const killed = await killAppGracefully(cfg.payload.executable, 5000);
    if (!killed.killed) {
      process.stderr.write(`painda: ${cfg.payload.executable} could not be terminated; aborting\n`);
      app.exit(EXIT_FATAL);
      return;
    }
  }

  if (!logger) logger = new InstallLogger(cfg.app.id);
  logger.info('silent install start', { installPath: safePath, args: process.argv });

  installController = new AbortController();
  try {
    const result = await runInstall({
      installPath: safePath,
      shortcuts: {
        desktop: cfg.pages.options.desktopShortcut,
        startMenu: cfg.pages.options.startMenuShortcut,
      },
      config: cfg,
      onProgress: (p) => process.stdout.write(JSON.stringify(p) + '\n'),
      logger,
      signal: installController.signal,
    });
    if (result.success) {
      const moved = await logger.relocateInto(safePath);
      if (moved) logger.info('log relocated', { path: moved });
      app.exit(EXIT_SUCCESS);
    } else if (result.cancelled) {
      app.exit(EXIT_USER_CANCELLED);
    } else {
      process.stderr.write(`painda: install failed: ${result.error ?? 'unknown error'}\n`);
      app.exit(EXIT_FATAL);
    }
  } catch (e) {
    process.stderr.write(`painda: unexpected error: ${(e as Error).message}\n`);
    app.exit(EXIT_FATAL);
  } finally {
    installController = null;
  }
}

/** Token resolver mirroring the IPC handler — usable before any window exists. */
function resolvePathTokensWith(cfg: RuntimeConfig, p: string): string {
  return p
    .replace(/\$\{PROGRAMFILES\}/g, process.env.PROGRAMFILES || 'C:\\Program Files')
    .replace(/\$\{LOCALAPPDATA\}/g,  process.env.LOCALAPPDATA  || '')
    .replace(/\$\{appId\}/g,         cfg.app.id)
    .replace(/\$\{appName\}/g,       cfg.app.name);
}
