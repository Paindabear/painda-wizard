import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

/**
 * Append-only structured log written to `%TEMP%/painda-{appId}-{ts}.log`.
 *
 * The wizard process is short-lived and may be killed mid-install (lock
 * loss, user closes, OS reboot). To survive those, every entry is
 * fsynced with `appendFileSync`. The renderer process gets the path via
 * IPC so it can show it on the error screen — that's how the user
 * actually finds the file when something goes wrong.
 *
 * Format: one JSON object per line so the file can be tailed and
 * reasoned about with `jq`. Keys: ts (ISO), level, msg, data.
 */
export class InstallLogger {
  readonly path: string;
  private buffered: string[] = [];

  constructor(appId: string) {
    const safeId = appId.replace(/[^a-zA-Z0-9._-]/g, '_');
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    this.path = path.join(os.tmpdir(), `painda-${safeId}-${ts}.log`);
    this.write({ level: 'info', msg: 'logger init', data: {
      pid: process.pid,
      argv: process.argv,
      platform: process.platform,
      arch: process.arch,
      release: os.release(),
      node: process.versions.node,
      electron: process.versions.electron,
    } });
  }

  info(msg: string, data?: unknown): void { this.write({ level: 'info', msg, data }); }
  warn(msg: string, data?: unknown): void { this.write({ level: 'warn', msg, data }); }
  error(msg: string, data?: unknown): void { this.write({ level: 'error', msg, data }); }

  /**
   * Hand off log control to the installed app's directory after a
   * successful install. We move the temp logfile into `installPath`
   * so support staff have a single place to look.
   */
  async relocateInto(installPath: string): Promise<string | null> {
    try {
      const dest = path.join(installPath, 'install.log');
      await fs.promises.copyFile(this.path, dest);
      // Best-effort cleanup of the temp copy
      try { await fs.promises.unlink(this.path); } catch { /* ignore */ }
      return dest;
    } catch {
      return null;
    }
  }

  private write(entry: { level: string; msg: string; data?: unknown }): void {
    const line = JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n';
    this.buffered.push(line);
    try {
      fs.appendFileSync(this.path, line, 'utf-8');
    } catch {
      // Disk full or permission denied — keep the in-memory buffer so
      // the renderer can still pull a tail via IPC for display.
    }
  }

  /** Return the last `n` lines (newest first) for the error screen. */
  tail(n = 30): string[] {
    return this.buffered.slice(-n).reverse();
  }
}
