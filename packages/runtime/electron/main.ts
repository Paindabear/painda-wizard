import { app, BrowserWindow, ipcMain, dialog, shell, protocol } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { runInstall, type InstallProgress } from './installer/run';
import { loadRuntimeConfig, type RuntimeConfig } from './config';
import { assertSafeOpenUrl, assertSafeInstallPath, sha256OfFile, compareSemver } from './security';
import { getInstalledVersion } from './installer/registry';

const IS_DEV  = process.env.PAINDA_DEV === '1';
const IS_UPDATE = process.argv.includes('--painda-update');
const ALLOW_DOWNGRADE = process.argv.includes('--painda-allow-downgrade');
const UPDATE_PATH = (() => {
  const i = process.argv.indexOf('--install-path');
  return i >= 0 ? process.argv[i + 1] ?? null : null;
})();

let mainWindow: BrowserWindow | null = null;
let runtimeConfig: RuntimeConfig | null = null;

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

  ipcMain.handle('painda:get-launch-mode', () => ({
    mode: IS_UPDATE ? 'update' : 'install',
    updatePath: UPDATE_PATH,
    allowDowngrade: ALLOW_DOWNGRADE,
  }));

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

  ipcMain.handle('painda:install', async (event, opts: { installPath: string; shortcuts: { desktop: boolean; startMenu: boolean } }) => {
    if (!runtimeConfig) runtimeConfig = await loadRuntimeConfig();
    const send = (p: InstallProgress) => event.sender.send('painda:install-progress', p);
    const safePath = assertSafeInstallPath(resolvePathTokens(opts.installPath));
    return runInstall({ ...opts, installPath: safePath, config: runtimeConfig, onProgress: send });
  });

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

  ipcMain.handle('painda:cancel', () => {
    app.quit();
  });

  ipcMain.handle('painda:minimize', () => mainWindow?.minimize());
  ipcMain.handle('painda:close', () => mainWindow?.close());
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
    dialog.showErrorBox('painda-wizard', `Failed to load runtime config:\n${(e as Error).message}`);
    app.quit();
    return;
  }
  createWindow();
});

app.on('window-all-closed', () => app.quit());
