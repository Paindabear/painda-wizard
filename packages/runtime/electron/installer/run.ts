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
import { psSingleQuote, sha256OfFile } from '../security';

export interface InstallProgress {
  phase: 'extract' | 'shortcuts' | 'registry' | 'finalize' | 'done' | 'error';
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
}

export interface InstallResult {
  success: boolean;
  installPath: string;
  exePath: string;
  error?: string;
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
  const { installPath, shortcuts, config, onProgress } = opts;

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

  try {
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
    });
    rollback.push(async () => {
      if (!installPathPreExisted) {
        await fs.promises.rm(installPath, { recursive: true, force: true });
      }
    });

    emit('extract', 100, 0, W_EXTRACT, 'Dateien kopiert');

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
    emit('shortcuts', 100, W_EXTRACT, W_SHORTCUTS, 'Verknüpfungen erstellt');

    // ---- Phase 3: Registry -----------------------------------------------
    emit('registry', 0, W_EXTRACT + W_SHORTCUTS, W_REGISTRY, 'Registriere in Windows…');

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
    });
    rollback.push(() => removeUninstallEntry(config.app.id));

    if (config.pages.options.launchOnStartup) {
      await registerRunOnStartup(config.app.id, exePath);
      rollback.push(() => removeRunOnStartup(config.app.id));
    }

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
    });

    emit('finalize', 60, W_EXTRACT + W_SHORTCUTS + W_REGISTRY, W_FINALIZE, 'Überprüfe Installation…');

    if (!fs.existsSync(exePath)) {
      throw new Error(`Executable nicht gefunden nach Installation: ${exePath}`);
    }

    emit('finalize', 100, W_EXTRACT + W_SHORTCUTS + W_REGISTRY, W_FINALIZE, 'Installation abgeschlossen');

    // ---- Done ------------------------------------------------------------
    onProgress({ phase: 'done', percent: 100 });
    return { success: true, installPath, exePath };

  } catch (e) {
    const err = (e as Error).message ?? String(e);
    // Best-effort rollback. We swallow individual cleanup failures so
    // a single broken step doesn't abort the rest of the unwind.
    while (rollback.length > 0) {
      const fn = rollback.pop()!;
      try { await fn(); } catch { /* ignore */ }
    }
    onProgress({ phase: 'error', percent: 0, error: err });
    return { success: false, installPath, exePath: '', error: err };
  }
}

// ---------------------------------------------------------------------------
// Uninstall script
// ---------------------------------------------------------------------------

interface UninstallScriptOpts {
  scriptPath: string;
  installPath: string;
  appId: string;
  appName: string;
  desktopShortcut: boolean;
  startMenuShortcut: boolean;
  publisher: string;
  /** Whether the app registered itself in HKCU…\Run on install. */
  launchOnStartup: boolean;
}

async function writeUninstallScript(o: UninstallScriptOpts): Promise<void> {
  // Embed all consumer-controlled strings as PowerShell single-quoted
  // literals. Single quotes within the value are doubled (PS escape),
  // and `$`/backticks are treated as plain text — preventing variable
  // expansion or command substitution from a malicious app name.
  const q = (s: string) => `'${psSingleQuote(s)}'`;

  const appNameLit   = q(o.appName);
  const installDirLit = q(o.installPath);
  const appIdLit     = q(o.appId);
  const publisherLit = o.publisher ? q(o.publisher) : null;

  const lines: string[] = [
    `# Uninstaller for ${o.appName.replace(/[\r\n]/g, ' ')}`,
    `# Auto-generated by painda-wizard — do not edit manually.`,
    `param([switch]$Silent)`,
    `Add-Type -AssemblyName System.Windows.Forms`,
    ``,
    `$appName   = ${appNameLit}`,
    `$installDir = ${installDirLit}`,
    `$regKey    = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + ${appIdLit}`,
    ``,
    `if (-not $Silent) {`,
    `  $ans = [System.Windows.Forms.MessageBox]::Show(`,
    `    "Möchten Sie $appName wirklich deinstallieren?",`,
    `    'Deinstallation',`,
    `    [System.Windows.Forms.MessageBoxButtons]::YesNo,`,
    `    [System.Windows.Forms.MessageBoxIcon]::Question`,
    `  )`,
    `  if ($ans -ne [System.Windows.Forms.DialogResult]::Yes) { exit 0 }`,
    `}`,
    ``,
    `# Remove shortcuts`,
  ];

  if (o.desktopShortcut) {
    lines.push(
      `$desktop = [Environment]::GetFolderPath('Desktop')`,
      `$lnk = Join-Path $desktop ($appName + '.lnk')`,
      `if (Test-Path -LiteralPath $lnk) { Remove-Item -LiteralPath $lnk -Force }`,
    );
  }
  if (o.startMenuShortcut) {
    // If publisher is set, the shortcut was placed in a sub-folder; remove that folder.
    // Otherwise remove just the individual .lnk file.
    if (publisherLit && o.publisher !== 'Unknown Publisher') {
      lines.push(
        `$sm = Join-Path $env:APPDATA ('Microsoft\\Windows\\Start Menu\\Programs\\' + ${publisherLit})`,
        `if (Test-Path -LiteralPath $sm) { Remove-Item -LiteralPath $sm -Recurse -Force }`,
      );
    } else {
      lines.push(
        `$sm = Join-Path $env:APPDATA ('Microsoft\\Windows\\Start Menu\\Programs\\' + $appName + '.lnk')`,
        `if (Test-Path -LiteralPath $sm) { Remove-Item -LiteralPath $sm -Force }`,
      );
    }
  }

  if (o.launchOnStartup) {
    lines.push(
      ``,
      `# Remove auto-start (HKCU Run)`,
      `$runKey = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'`,
      `Remove-ItemProperty -Path $runKey -Name ${appIdLit} -ErrorAction SilentlyContinue`,
    );
  }

  lines.push(
    ``,
    `# Remove registry entry`,
    `if (Test-Path -LiteralPath $regKey) { Remove-Item -LiteralPath $regKey -Recurse -Force }`,
    ``,
    `# Remove install directory (schedule via cmd /c start so this script isn't locked)`,
    `Start-Process cmd.exe -ArgumentList ('/c timeout /t 2 /nobreak >nul & rd /s /q "' + $installDir + '"') -WindowStyle Hidden`,
    ``,
    `if (-not $Silent) {`,
    `  [System.Windows.Forms.MessageBox]::Show(`,
    `    "$appName wurde erfolgreich deinstalliert.",`,
    `    'Deinstallation abgeschlossen',`,
    `    [System.Windows.Forms.MessageBoxButtons]::OK,`,
    `    [System.Windows.Forms.MessageBoxIcon]::Information`,
    `  ) | Out-Null`,
    `}`,
  );

  await fs.promises.writeFile(o.scriptPath, lines.join('\r\n'), 'utf-8');
  // Write hash sidecar so the wizard can verify the script hasn't been
  // tampered with before invoking it during uninstall.
  await fs.promises.writeFile(o.scriptPath + '.sha256', sha256OfFile(o.scriptPath), 'utf-8');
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
