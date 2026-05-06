import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';
import type { RuntimeConfig } from '../config';
import { copyRecursive } from './extract';
import { createDesktopShortcut, createStartMenuShortcut, removeShortcut } from './shortcuts';
import {
  registerUninstallEntry,
  removeUninstallEntry,
  registerRunOnStartup,
  removeRunOnStartup,
} from './registry';
import type { InstallLogger } from '../logger';
import { writeUninstallScript } from './uninstall-script';
import { runHook, resolveHookPath } from './hooks';

export interface InstallProgress {
  phase: 'extract' | 'shortcuts' | 'registry' | 'finalize' | 'done' | 'error' | 'cancelled';
  /** 0..100 */
  percent: number;
  message?: string;
  error?: string;
}

export interface InstallOptions {
  installPath: string;
  shortcuts: { desktop: boolean; startMenu: boolean };
  config: RuntimeConfig;
  onProgress: (p: InstallProgress) => void;
  /** Optional structured log; phases and errors are appended. */
  logger?: InstallLogger;
  /**
   * Optional cancel signal. When aborted, the install bails at the
   * next phase boundary and triggers the LIFO rollback stack so the
   * user is never left with a partial install. The `phase` field of
   * the final progress event is `'cancelled'`.
   */
  signal?: AbortSignal;
}

export interface InstallResult {
  success: boolean;
  installPath: string;
  exePath: string;
  error?: string;
  /** True if the user aborted via cancelInstall (vs success/error). */
  cancelled?: boolean;
  /**
   * If a postInstall hook exited non-zero, the install is still
   * considered successful but this field carries the diagnostic for
   * the UI to surface to the user.
   */
  postInstallWarning?: { exitCode: number | null; stderr?: string; error?: string };
}

// ---------------------------------------------------------------------------
// Phase weight budget (must sum to 100)
// ---------------------------------------------------------------------------
const W_EXTRACT   = 62;   // 0   → 62
const W_SHORTCUTS = 10;   // 62  → 72
const W_REGISTRY  = 10;   // 72  → 82
const W_FINALIZE  = 16;   // 82  → 98  (uninstall script + verification)
//                         + 2  = 100  (done)

/**
 * Run the full installation pipeline:
 *
 *  1. Copy payload from resources/payload → installPath            (0–62 %)
 *  2. Create desktop / start-menu shortcuts                        (62–72 %)
 *  3. Register in HKCU Uninstall so "Add/Remove Programs" shows it (72–82 %)
 *  4. Write uninstall.ps1 + verify exe                            (82–98 %)
 *  5. Done                                                         (100 %)
 */
export async function runInstall(opts: InstallOptions): Promise<InstallResult> {
  const { installPath, shortcuts, config, onProgress, logger, signal } = opts;
  /** Throw a tagged error at phase boundaries when the user cancels. */
  const checkCancelled = () => {
    if (signal?.aborted) {
      const e = new Error('install cancelled by user');
      (e as Error & { isCancellation?: true }).isCancellation = true;
      throw e;
    }
  };

  const emit = (
    phase: InstallProgress['phase'],
    phasePct: number,   // 0..100 within this phase
    phaseStart: number, // absolute start %
    phaseWeight: number,
    message?: string,
  ) => {
    const percent = Math.round(phaseStart + (phasePct / 100) * phaseWeight);
    onProgress({ phase, percent, message });
  };

  // LIFO stack of compensating actions for partial-install rollback.
  // Each step pushes a cleanup *after* its work succeeds. On error we
  // run them in reverse so the user is never left with a half-installed
  // app: half-extracted files, dangling shortcuts, registry entries
  // pointing at a directory that no longer exists.
  const rollback: Array<() => Promise<void>> = [];
  // Whether the install dir existed *before* we started copying. If
  // it did, we leave it alone on rollback (only delete the files we
  // wrote would be ideal, but that is much more invasive — instead we
  // refuse to nuke a pre-existing directory).
  const installPathPreExisted = fs.existsSync(installPath);

  let postInstallWarning: InstallResult['postInstallWarning'];

  try {
    // ---- Phase 0: preInstall hook (optional) ----------------------------
    // We mkdir the install path *before* the hook so the hook script
    // can use it as cwd. If the hook fails, rollback wipes the dir.
    if (!installPathPreExisted) {
      await fs.promises.mkdir(installPath, { recursive: true });
      // Pre-register the cleanup before any further work so a failing
      // hook (or extract) leaves nothing behind.
      rollback.push(async () => {
        await fs.promises.rm(installPath, { recursive: true, force: true });
      });
    }

    checkCancelled();

    if (resolveHookPath('preInstall', config)) {
      emit('extract', 0, 0, W_EXTRACT, 'Pre-Install Hook…');
      const r = await runHook({ phase: 'preInstall', installPath, config, logger });
      if (r.ran && r.exitCode !== 0) {
        const detail = r.stderr || r.error || `exit code ${r.exitCode}`;
        throw new Error(`preInstall hook failed: ${detail}`);
      }
    }

    checkCancelled();

    // ---- Phase 1: Extract -----------------------------------------------
    const payloadSrc = path.join(
      process.resourcesPath ?? path.resolve(__dirname, '../../resources'),
      'payload',
    );
    if (!fs.existsSync(payloadSrc)) {
      throw new Error(`Payload directory not found: ${payloadSrc}`);
    }

    await copyRecursive(payloadSrc, installPath, ({ done, total, bytesDone, bytesTotal }) => {
      const pct = total > 0 ? (done / total) * 100 : 0;
      const mb  = (bytesDone / 1024 / 1024).toFixed(1);
      const mbT = (bytesTotal / 1024 / 1024).toFixed(1);
      emit('extract', pct, 0, W_EXTRACT, `Kopiere Dateien… ${done}/${total} (${mb} / ${mbT} MB)`);
      // Cancel-check inside the copy loop so a user click during
      // extraction doesn't have to wait for the whole payload.
      checkCancelled();
    });
    // Note: install-dir cleanup rollback was registered before the
    // preInstall hook so a hook failure also wipes the (empty) dir.

    logger?.info('extract complete', { installPath });
    emit('extract', 100, 0, W_EXTRACT, 'Dateien kopiert');

    checkCancelled();

    // ---- Phase 2: Shortcuts ----------------------------------------------
    emit('shortcuts', 0, W_EXTRACT, W_SHORTCUTS, 'Erstelle Verknüpfungen…');

    const exeName = config.payload.executable.replace(/\\/g, path.sep);
    const exePath = path.join(installPath, exeName);
    const shortcutOpts = {
      name: config.app.name,
      exePath,
      description: config.app.tagline ?? config.app.name,
    };

    if (shortcuts.desktop) {
      const lnk = await createDesktopShortcut(shortcutOpts);
      rollback.push(() => removeShortcut(lnk));
      emit('shortcuts', 50, W_EXTRACT, W_SHORTCUTS, 'Desktop-Verknüpfung erstellt');
    }
    let startMenuFolder: string | null = null;
    if (shortcuts.startMenu) {
      const pub = config.app.publisher;
      const folder = (pub && pub !== 'Unknown Publisher') ? pub : undefined;
      const lnk = await createStartMenuShortcut({ ...shortcutOpts, folder });
      if (folder) startMenuFolder = path.dirname(lnk);
      rollback.push(async () => {
        await removeShortcut(lnk);
        // Clean up the publisher sub-folder if we created it and it's now empty.
        if (startMenuFolder) {
          try {
            const entries = await fs.promises.readdir(startMenuFolder);
            if (entries.length === 0) await fs.promises.rmdir(startMenuFolder);
          } catch { /* ignore */ }
        }
      });
      emit('shortcuts', 100, W_EXTRACT, W_SHORTCUTS, 'Startmenü-Verknüpfung erstellt');
    }
    logger?.info('shortcuts complete', { desktop: shortcuts.desktop, startMenu: shortcuts.startMenu });
    emit('shortcuts', 100, W_EXTRACT, W_SHORTCUTS, 'Verknüpfungen erstellt');

    checkCancelled();

    // ---- Phase 3: Registry -----------------------------------------------
    emit('registry', 0, W_EXTRACT + W_SHORTCUTS, W_REGISTRY, 'Registriere in Windows…');

    // installMode controls which hive we touch:
    //   per-user    → HKCU (no admin), shows in this user's Add/Remove
    //   per-machine → HKLM (admin required), system-wide entry
    // Caller (build.ts → executionLevel manifest, or UI gate) is
    // responsible for ensuring the process is elevated when per-machine.
    const hive = config.pages.options.installMode === 'per-machine' ? 'HKLM' : 'HKCU';

    const uninstallScript = path.join(installPath, 'uninstall.ps1');
    const uninstallString = `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${uninstallScript}"`;
    const quietUninstall  = `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${uninstallScript}" -Silent`;

    const estimatedKb = Math.round(dirSizeKb(installPath));

    await registerUninstallEntry({
      appId:                config.app.id,
      displayName:          config.app.name,
      displayVersion:       config.app.version,
      publisher:            config.app.publisher,
      publisherUrl:         config.app.publisherUrl,
      installLocation:      installPath,
      uninstallString,
      quietUninstallString: quietUninstall,
      displayIcon:          exePath,
      estimatedSizeKb:      estimatedKb,
      hive,
    });
    rollback.push(() => removeUninstallEntry(config.app.id, hive));

    if (config.pages.options.launchOnStartup) {
      await registerRunOnStartup(config.app.id, exePath, hive);
      rollback.push(() => removeRunOnStartup(config.app.id, hive));
    }

    logger?.info('registry complete', { appId: config.app.id, autostart: config.pages.options.launchOnStartup });
    emit('registry', 100, W_EXTRACT + W_SHORTCUTS, W_REGISTRY, 'In Windows registriert');

    // ---- Phase 4: Finalize (uninstall script + verification) -------------
    emit('finalize', 0, W_EXTRACT + W_SHORTCUTS + W_REGISTRY, W_FINALIZE, 'Erstelle Deinstallationsskript…');

    await writeUninstallScript({
      scriptPath: uninstallScript,
      installPath,
      appId: config.app.id,
      appName: config.app.name,
      desktopShortcut: shortcuts.desktop,
      startMenuShortcut: shortcuts.startMenu,
      publisher: config.app.publisher,
      launchOnStartup: config.pages.options.launchOnStartup,
      hive,
    });

    emit('finalize', 60, W_EXTRACT + W_SHORTCUTS + W_REGISTRY, W_FINALIZE, 'Überprüfe Installation…');

    if (!fs.existsSync(exePath)) {
      throw new Error(`Executable nicht gefunden nach Installation: ${exePath}`);
    }

    // ---- Phase 4b: postInstall hook (optional) --------------------------
    // postInstall failures are NOT fatal — the user already has a
    // working app. We surface the warning via InstallResult so the UI
    // can show a non-blocking notice on the Finish page.
    if (resolveHookPath('postInstall', config)) {
      emit('finalize', 80, W_EXTRACT + W_SHORTCUTS + W_REGISTRY, W_FINALIZE, 'Post-Install Hook…');
      const r = await runHook({ phase: 'postInstall', installPath, config, logger });
      if (r.ran && r.exitCode !== 0) {
        postInstallWarning = {
          exitCode: r.exitCode,
          stderr: r.stderr,
          error: r.error,
        };
        logger?.warn('postInstall hook returned non-zero — install considered successful', postInstallWarning);
      }
    }

    emit('finalize', 100, W_EXTRACT + W_SHORTCUTS + W_REGISTRY, W_FINALIZE, 'Installation abgeschlossen');

    // ---- Done ------------------------------------------------------------
    onProgress({ phase: 'done', percent: 100 });
    return { success: true, installPath, exePath, postInstallWarning };

  } catch (e) {
    const err = e as Error & { isCancellation?: true };
    const cancelled = err.isCancellation === true;
    const msg = err.message ?? String(e);
    // Best-effort rollback. We swallow individual cleanup failures so
    // a single broken step doesn't abort the rest of the unwind.
    while (rollback.length > 0) {
      const fn = rollback.pop()!;
      try { await fn(); } catch { /* ignore */ }
    }
    if (cancelled) {
      logger?.info('install cancelled — rollback complete');
      onProgress({ phase: 'cancelled', percent: 0, message: 'Installation abgebrochen' });
      return { success: false, installPath, exePath: '', error: msg, cancelled: true };
    }
    onProgress({ phase: 'error', percent: 0, error: msg });
    return { success: false, installPath, exePath: '', error: msg };
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function dirSizeKb(dir: string): number {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop()!;
    try {
      const st = fs.statSync(cur);
      if (st.isDirectory()) {
        for (const child of fs.readdirSync(cur)) stack.push(path.join(cur, child));
      } else {
        total += st.size;
      }
    } catch { /* ignore permission errors */ }
  }
  return total / 1024;
}
