import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';

const exec = promisify(execFile);

/**
 * Create a Windows .lnk shortcut.
 *
 * Approach: shell out to PowerShell, use the WScript.Shell COM object.
 * Pure built-in, no native deps, works on every supported Windows version.
 */
async function createLnk(opts: {
  shortcutPath: string;
  targetPath: string;
  arguments?: string;
  workingDirectory?: string;
  description?: string;
  iconLocation?: string;
}): Promise<void> {
  const escape = (s: string) => s.replace(/"/g, '`"');
  const ps = [
    `$WshShell = New-Object -ComObject WScript.Shell`,
    `$Shortcut = $WshShell.CreateShortcut("${escape(opts.shortcutPath)}")`,
    `$Shortcut.TargetPath = "${escape(opts.targetPath)}"`,
    opts.arguments && `$Shortcut.Arguments = "${escape(opts.arguments)}"`,
    opts.workingDirectory && `$Shortcut.WorkingDirectory = "${escape(opts.workingDirectory)}"`,
    opts.description && `$Shortcut.Description = "${escape(opts.description)}"`,
    opts.iconLocation && `$Shortcut.IconLocation = "${escape(opts.iconLocation)}"`,
    `$Shortcut.Save()`,
  ].filter(Boolean).join('; ');

  await exec('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy', 'Bypass',
    '-Command', ps,
  ], { windowsHide: true });
}

export interface ShortcutOptions {
  /** Display name for the shortcut, e.g. "DEVK Management". */
  name: string;
  /** Path to the target executable. */
  exePath: string;
  /** Optional description / tooltip. */
  description?: string;
}

export async function createDesktopShortcut(opts: ShortcutOptions): Promise<string> {
  const desktop = app.getPath('desktop');
  const lnkPath = path.join(desktop, `${opts.name}.lnk`);
  await createLnk({
    shortcutPath: lnkPath,
    targetPath: opts.exePath,
    workingDirectory: path.dirname(opts.exePath),
    description: opts.description,
    iconLocation: opts.exePath,
  });
  return lnkPath;
}

export async function createStartMenuShortcut(opts: ShortcutOptions & { folder?: string }): Promise<string> {
  const startMenu = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const dir = opts.folder ? path.join(startMenu, opts.folder) : startMenu;
  await fs.promises.mkdir(dir, { recursive: true });
  const lnkPath = path.join(dir, `${opts.name}.lnk`);
  await createLnk({
    shortcutPath: lnkPath,
    targetPath: opts.exePath,
    workingDirectory: path.dirname(opts.exePath),
    description: opts.description,
    iconLocation: opts.exePath,
  });
  return lnkPath;
}

export async function removeShortcut(shortcutPath: string): Promise<void> {
  try {
    await fs.promises.unlink(shortcutPath);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
}
