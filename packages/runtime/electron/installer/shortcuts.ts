import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';
import { psSingleQuote } from '../security';

const exec = promisify(execFile);

/**
 * Create a Windows .lnk shortcut.
 *
 * Approach: shell out to PowerShell, use the WScript.Shell COM object.
 * Pure built-in, no native deps, works on every supported Windows version.
 *
 * Security: All user-controlled values are embedded as PowerShell *single-quoted*
 * literals. Double-quoted PS strings expand `$()`, `${}` and backticks — using
 * them with user paths (e.g. `C:\Users\foo\$(calc).exe`) is a code-execution
 * vector. Single quotes treat everything as literal text; the only escape is
 * doubling a single quote (handled by `psSingleQuote`).
 */
async function createLnk(opts: {
  shortcutPath: string;
  targetPath: string;
  arguments?: string;
  workingDirectory?: string;
  description?: string;
  iconLocation?: string;
}): Promise<void> {
  const q = (s: string) => `'${psSingleQuote(s)}'`;
  const ps = [
    `$WshShell = New-Object -ComObject WScript.Shell`,
    `$Shortcut = $WshShell.CreateShortcut(${q(opts.shortcutPath)})`,
    `$Shortcut.TargetPath = ${q(opts.targetPath)}`,
    opts.arguments && `$Shortcut.Arguments = ${q(opts.arguments)}`,
    opts.workingDirectory && `$Shortcut.WorkingDirectory = ${q(opts.workingDirectory)}`,
    opts.description && `$Shortcut.Description = ${q(opts.description)}`,
    opts.iconLocation && `$Shortcut.IconLocation = ${q(opts.iconLocation)}`,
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
