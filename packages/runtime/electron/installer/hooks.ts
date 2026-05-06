import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import * as fs from 'fs';
import type { RuntimeConfig } from '../config';
import type { InstallLogger } from '../logger';

const exec = promisify(execFile);

export type HookPhase = 'preInstall' | 'postInstall';

export interface HookResult {
  ran: boolean;
  /** Process exit code, or null if the hook didn't run. */
  exitCode: number | null;
  /** Captured stdout (trimmed, max 4 KB). */
  stdout?: string;
  /** Captured stderr (trimmed, max 4 KB). */
  stderr?: string;
  /** Error if the hook failed to launch (vs ran-and-returned-nonzero). */
  error?: string;
}

/**
 * Resolve the hook script path inside the packaged installer's
 * resources/hooks/ directory. Returns null if the consumer didn't
 * configure a hook for this phase.
 *
 * The build pipeline always copies hook scripts to the canonical
 * filenames `preInstall.ps1` / `postInstall.ps1` inside the staged
 * resources, so we don't need to consult the config's source path.
 */
export function resolveHookPath(phase: HookPhase, config: RuntimeConfig): string | null {
  if (!config.hooks?.[phase]) return null;
  const resourcesRoot =
    process.resourcesPath ?? path.resolve(__dirname, '../../resources');
  const hooksDir = path.join(resourcesRoot, 'hooks');
  const candidate = path.join(hooksDir, `${phase}.ps1`);
  return fs.existsSync(candidate) ? candidate : null;
}

/**
 * Run a PowerShell hook script with cwd=installPath and a controlled
 * env that exposes the install context. The hook is launched with the
 * usual hardening flags (no profile, non-interactive, bypass policy)
 * so it behaves identically across user machines regardless of their
 * PowerShell setup.
 *
 * Output is captured (max ~4 KB per stream) for surfacing in logs and
 * the wizard UI on error.
 */
export async function runHook(opts: {
  phase: HookPhase;
  installPath: string;
  config: RuntimeConfig;
  logger?: InstallLogger;
}): Promise<HookResult> {
  const { phase, installPath, config, logger } = opts;
  const scriptPath = resolveHookPath(phase, config);
  if (!scriptPath) return { ran: false, exitCode: null };

  logger?.info(`hook ${phase} starting`, { scriptPath, cwd: installPath });

  const env = {
    ...process.env,
    PAINDA_INSTALL_PATH: installPath,
    PAINDA_APP_ID: config.app.id,
    PAINDA_APP_VERSION: config.app.version,
    PAINDA_APP_NAME: config.app.name,
    PAINDA_PHASE: phase,
  };

  try {
    const { stdout, stderr } = await exec(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy', 'Bypass',
        '-File', scriptPath,
      ],
      {
        cwd: installPath,
        env,
        windowsHide: true,
        // 60 s should be more than enough for typical first-run setup.
        // VC++ redist installers can take longer; we lean on the consumer
        // to keep hooks fast and idempotent.
        timeout: 60_000,
        maxBuffer: 4 * 1024 * 1024, // 4 MB
      },
    );
    const r: HookResult = {
      ran: true,
      exitCode: 0,
      stdout: trim(stdout),
      stderr: trim(stderr),
    };
    logger?.info(`hook ${phase} ok`, { stdout: r.stdout, stderr: r.stderr });
    return r;
  } catch (e) {
    // node's promisified execFile rejects on non-zero exit OR on launch
    // failure (ENOENT etc). Both come back here.
    const err = e as NodeJS.ErrnoException & {
      code?: number | string;
      stdout?: string;
      stderr?: string;
      killed?: boolean;
    };
    const exitCode = typeof err.code === 'number' ? err.code : null;
    const r: HookResult = {
      ran: true,
      exitCode,
      stdout: trim(err.stdout ?? ''),
      stderr: trim(err.stderr ?? ''),
      error: err.killed ? 'hook timed out (60 s)' : (typeof err.code === 'string' ? err.code : err.message),
    };
    logger?.error(`hook ${phase} failed`, { exitCode, stderr: r.stderr, error: r.error });
    return r;
  }
}

function trim(s: string): string {
  if (!s) return '';
  const out = s.length > 4096 ? s.slice(0, 4096) + '\n…(truncated)' : s;
  return out.trimEnd();
}
