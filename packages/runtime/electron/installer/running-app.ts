import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';

const exec = promisify(execFile);

export interface RunningCheck {
  running: boolean;
  pids: number[];
}

/**
 * Check whether any process matching the given exe basename is currently
 * running on this machine. Uses Windows' built-in `tasklist` — no native
 * deps, available on every supported Windows version.
 *
 * The `imageName` arg is matched case-insensitively against the
 * "Image Name" column of tasklist (e.g. `MyApp.exe`). Path separators
 * are stripped — pass the basename only.
 */
export async function isAppRunning(imageName: string): Promise<RunningCheck> {
  const exe = path.basename(imageName).trim();
  if (!exe || !/\.exe$/i.test(exe)) {
    return { running: false, pids: [] };
  }
  // tasklist /FI "IMAGENAME eq foo.exe" /FO CSV /NH
  //   - /FI filters by image name (case-insensitive on Windows)
  //   - /FO CSV produces machine-parseable output
  //   - /NH omits the header row
  // CSV columns: "Image Name","PID","Session Name","Session#","Mem Usage"
  try {
    const { stdout } = await exec(
      'tasklist',
      ['/FI', `IMAGENAME eq ${exe}`, '/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 10_000, maxBuffer: 1024 * 1024 },
    );
    // tasklist prints `INFO: No tasks are running which match the specified criteria.`
    // when nothing matches — contains no comma so easy to detect.
    const trimmed = stdout.trim();
    if (!trimmed || /^INFO:/i.test(trimmed)) {
      return { running: false, pids: [] };
    }
    const pids: number[] = [];
    for (const line of trimmed.split(/\r?\n/)) {
      const cols = parseCsvRow(line);
      if (cols.length < 2) continue;
      const pidStr = cols[1];
      const pid = pidStr === undefined ? NaN : Number(pidStr);
      if (Number.isInteger(pid) && pid > 0) pids.push(pid);
    }
    return { running: pids.length > 0, pids };
  } catch {
    // tasklist failures (e.g. policy restriction) treated as "unknown"
    // — we choose `not running` to avoid blocking the user. The install
    // step that actually copies files will fail loudly if locked.
    return { running: false, pids: [] };
  }
}

export type KillResult = {
  killed: boolean;
  /** Which path was used: graceful WM_CLOSE, force /F, or timed out. */
  method: 'graceful' | 'force' | 'noop' | 'timeout';
  remainingPids: number[];
};

/**
 * Try to close the app politely first (no /F → sends WM_CLOSE on
 * Windows, allowing a clean shutdown), wait up to `timeoutMs`, then
 * escalate to /F if still running.
 *
 * Always returns rather than throwing — the caller decides what to do
 * if `killed === false` (e.g. show the running-app gate again).
 */
export async function killAppGracefully(
  imageName: string,
  timeoutMs = 5000,
): Promise<KillResult> {
  const exe = path.basename(imageName).trim();
  if (!exe || !/\.exe$/i.test(exe)) {
    return { killed: false, method: 'noop', remainingPids: [] };
  }

  const { running: initiallyRunning } = await isAppRunning(exe);
  if (!initiallyRunning) {
    return { killed: true, method: 'noop', remainingPids: [] };
  }

  // Step 1: graceful close via WM_CLOSE (no /F).
  try {
    await exec('taskkill', ['/IM', exe], {
      windowsHide: true,
      timeout: 10_000,
    });
  } catch {
    // taskkill returns non-zero when no matching process — ignore.
  }

  // Poll up to timeoutMs for the process to actually exit.
  const deadline = Date.now() + Math.max(0, timeoutMs);
  const pollInterval = 200;
  while (Date.now() < deadline) {
    const r = await isAppRunning(exe);
    if (!r.running) {
      return { killed: true, method: 'graceful', remainingPids: [] };
    }
    await sleep(pollInterval);
  }

  // Step 2: force kill remaining processes.
  const stillRunning = await isAppRunning(exe);
  if (!stillRunning.running) {
    return { killed: true, method: 'graceful', remainingPids: [] };
  }
  try {
    await exec('taskkill', ['/F', '/IM', exe, '/T'], {
      windowsHide: true,
      timeout: 10_000,
    });
  } catch {
    /* swallow — final isAppRunning check determines outcome */
  }
  // Final poll — give it a moment to actually unwind.
  await sleep(300);
  const final = await isAppRunning(exe);
  if (!final.running) {
    return { killed: true, method: 'force', remainingPids: [] };
  }
  return { killed: false, method: 'timeout', remainingPids: final.pids };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Parse a single CSV row as produced by `tasklist /FO CSV`. Fields are
 * always quoted with double-quotes; embedded double-quotes are doubled
 * ("") per RFC 4180. We keep this small and dependency-free since it's
 * only used here.
 */
export function parseCsvRow(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  let cur = '';
  let inQuotes = false;
  while (i < line.length) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      cur += c;
      i++;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (c === ',') {
      out.push(cur);
      cur = '';
      i++;
      continue;
    }
    cur += c;
    i++;
  }
  out.push(cur);
  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
