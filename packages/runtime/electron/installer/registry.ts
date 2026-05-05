import { execFile } from 'child_process';
import { promisify } from 'util';

const exec = promisify(execFile);

const UNINSTALL_KEY_PREFIX = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall';

/**
 * Register the application in Add/Remove Programs (HKCU, no admin needed).
 *
 * This is the same shape NSIS / WiX / electron-builder write — Windows
 * picks up the entry automatically and shows it in Settings → Apps.
 */
export interface UninstallEntry {
  /** Subkey name. Use the reverse-DNS app id, e.g. com.devk.management. */
  appId: string;
  displayName: string;
  displayVersion: string;
  publisher: string;
  installLocation: string;
  /** Full command line that runs the uninstaller. */
  uninstallString: string;
  /** Optional silent uninstall (omit args). */
  quietUninstallString?: string;
  /** Path to .ico or to the main exe (Windows pulls icon from exe). */
  displayIcon?: string;
  /** Estimated size in KB (shown next to the entry). */
  estimatedSizeKb?: number;
  /** URL shown as "Help link" in Settings. */
  publisherUrl?: string;
}

export async function registerUninstallEntry(entry: UninstallEntry): Promise<void> {
  const key = `${UNINSTALL_KEY_PREFIX}\\${entry.appId}`;

  const adds: Array<[string, 'REG_SZ' | 'REG_DWORD', string]> = [
    ['DisplayName', 'REG_SZ', entry.displayName],
    ['DisplayVersion', 'REG_SZ', entry.displayVersion],
    ['Publisher', 'REG_SZ', entry.publisher],
    ['InstallLocation', 'REG_SZ', entry.installLocation],
    ['UninstallString', 'REG_SZ', entry.uninstallString],
    ['NoModify', 'REG_DWORD', '1'],
    ['NoRepair', 'REG_DWORD', '1'],
  ];
  if (entry.quietUninstallString) adds.push(['QuietUninstallString', 'REG_SZ', entry.quietUninstallString]);
  if (entry.displayIcon) adds.push(['DisplayIcon', 'REG_SZ', entry.displayIcon]);
  if (entry.publisherUrl) adds.push(['HelpLink', 'REG_SZ', entry.publisherUrl]);
  if (entry.estimatedSizeKb) adds.push(['EstimatedSize', 'REG_DWORD', String(entry.estimatedSizeKb)]);

  for (const [name, type, data] of adds) {
    await exec('reg.exe', ['add', key, '/v', name, '/t', type, '/d', data, '/f'], { windowsHide: true });
  }
}

export async function removeUninstallEntry(appId: string): Promise<void> {
  const key = `${UNINSTALL_KEY_PREFIX}\\${appId}`;
  try {
    await exec('reg.exe', ['delete', key, '/f'], { windowsHide: true });
  } catch {
    // Key may not exist (already uninstalled) — ignore
  }
}

/**
 * Read DisplayVersion from the HKCU Uninstall entry that we wrote on
 * install. Returns `null` if the key is missing (= not installed) or
 * the value couldn't be parsed.
 */
export async function getInstalledVersion(appId: string): Promise<string | null> {
  const key = `${UNINSTALL_KEY_PREFIX}\\${appId}`;
  try {
    const { stdout } = await exec(
      'reg.exe',
      ['query', key, '/v', 'DisplayVersion'],
      { windowsHide: true },
    );
    // Output looks like:
    //   HKEY_CURRENT_USER\Software\…\appId
    //       DisplayVersion    REG_SZ    1.2.3
    const match = stdout.match(/DisplayVersion\s+REG_SZ\s+(.+?)\s*$/m);
    return match?.[1]?.trim() ?? null;
  } catch {
    return null;
  }
}

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

/**
 * Register the app to launch when the current user signs in. The
 * value data is the full path to the exe, double-quoted so paths with
 * spaces survive Windows' command-line parsing.
 */
export async function registerRunOnStartup(valueName: string, exePath: string): Promise<void> {
  await exec(
    'reg.exe',
    ['add', RUN_KEY, '/v', valueName, '/t', 'REG_SZ', '/d', `"${exePath}"`, '/f'],
    { windowsHide: true },
  );
}

export async function removeRunOnStartup(valueName: string): Promise<void> {
  try {
    await exec('reg.exe', ['delete', RUN_KEY, '/v', valueName, '/f'], { windowsHide: true });
  } catch {
    // Value may not exist — ignore
  }
}
