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
