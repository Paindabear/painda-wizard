import { execFile } from 'child_process';
import { promisify } from 'util';

const exec = promisify(execFile);

/**
 * Registry hive selector. `HKCU` = current user only (no admin required,
 * default for per-user installs). `HKLM` = local machine, visible to
 * every user, requires admin privileges (`installMode: per-machine`).
 */
export type Hive = 'HKCU' | 'HKLM';

const uninstallKey = (hive: Hive, appId: string): string =>
  `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${appId}`;

const runKey = (hive: Hive): string =>
  `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Run`;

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
  /**
   * Where to write the entry. Default is `HKCU` (no admin needed).
   * Use `HKLM` for per-machine installs — caller must already be
   * elevated, otherwise reg.exe rejects the write.
   */
  hive?: Hive;
}

/**
 * Register the application in Add/Remove Programs.
 *
 * This is the same shape NSIS / WiX / electron-builder write — Windows
 * picks up the entry automatically and shows it in Settings → Apps.
 */
export async function registerUninstallEntry(entry: UninstallEntry): Promise<void> {
  const hive = entry.hive ?? 'HKCU';
  const key = uninstallKey(hive, entry.appId);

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

export async function removeUninstallEntry(appId: string, hive: Hive = 'HKCU'): Promise<void> {
  const key = uninstallKey(hive, appId);
  try {
    await exec('reg.exe', ['delete', key, '/f'], { windowsHide: true });
  } catch {
    // Key may not exist (already uninstalled) — ignore
  }
}

/**
 * Read DisplayVersion from the Uninstall entry that we wrote on install.
 * Searches HKCU first, then HKLM, so a per-machine install on top of an
 * old per-user install (or vice-versa) is detected either way.
 *
 * Returns `null` if the key is missing in both hives (= not installed)
 * or the value couldn't be parsed.
 */
export async function getInstalledVersion(appId: string): Promise<string | null> {
  for (const hive of ['HKCU', 'HKLM'] as const) {
    const v = await readVersionFromHive(hive, appId);
    if (v) return v;
  }
  return null;
}

async function readVersionFromHive(hive: Hive, appId: string): Promise<string | null> {
  const key = uninstallKey(hive, appId);
  try {
    const { stdout } = await exec(
      'reg.exe',
      ['query', key, '/v', 'DisplayVersion'],
      { windowsHide: true },
    );
    const match = stdout.match(/DisplayVersion\s+REG_SZ\s+(.+?)\s*$/m);
    return match?.[1]?.trim() ?? null;
  } catch {
    return null;
  }
}

/**
 * Read the install location stored at install time. Used by the update
 * flow as a fallback when `--install-path` is not provided on the
 * command line — electron-updater hooks should always pass it, but
 * not every consumer integration does.
 *
 * Searches HKCU, then HKLM. Returns null if neither hive has the key.
 */
export async function getInstalledLocation(appId: string): Promise<string | null> {
  for (const hive of ['HKCU', 'HKLM'] as const) {
    const key = uninstallKey(hive, appId);
    try {
      const { stdout } = await exec(
        'reg.exe',
        ['query', key, '/v', 'InstallLocation'],
        { windowsHide: true },
      );
      const match = stdout.match(/InstallLocation\s+REG_SZ\s+(.+?)\s*$/m);
      const v = match?.[1]?.trim();
      if (v) return v;
    } catch {
      /* try next hive */
    }
  }
  return null;
}

/**
 * Register the app to launch on user sign-in (HKCU) or system boot
 * (HKLM, requires admin). The exe path is double-quoted so paths with
 * spaces survive Windows' command-line parsing.
 */
export async function registerRunOnStartup(
  valueName: string,
  exePath: string,
  hive: Hive = 'HKCU',
): Promise<void> {
  await exec(
    'reg.exe',
    ['add', runKey(hive), '/v', valueName, '/t', 'REG_SZ', '/d', `"${exePath}"`, '/f'],
    { windowsHide: true },
  );
}

export async function removeRunOnStartup(valueName: string, hive: Hive = 'HKCU'): Promise<void> {
  try {
    await exec('reg.exe', ['delete', runKey(hive), '/v', valueName, '/f'], { windowsHide: true });
  } catch {
    // Value may not exist — ignore
  }
}
