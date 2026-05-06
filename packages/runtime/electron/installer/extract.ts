import * as path from 'path';
import * as nodeFs from 'fs';

// Use original-fs to bypass Electron's ASAR patching.
// Without this, ANY path ending in ".asar" is treated as a virtual directory,
// causing fs.stat() to report app.asar (inside the payload) as a directory
// and mkdir() to fail with EEXIST when trying to copy it.
//
// `original-fs` only exists inside Electron's runtime. When this file
// is imported by Node tests (vitest) the require() call throws —
// fall back to the standard `fs` module so the pure helpers below
// (copyFileWithRetry et al.) remain unit-testable.
const ofs: typeof import('fs') = (() => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('original-fs') as typeof import('fs');
  } catch {
    return nodeFs;
  }
})();

export interface ExtractProgress {
  /** Files completed so far */
  done: number;
  /** Total file count */
  total: number;
  /** Bytes completed */
  bytesDone: number;
  /** Total bytes */
  bytesTotal: number;
}

/**
 * Recursively copies `src` into `dst`, reporting per-file progress.
 * Overwrites existing files. Skips symlinks and special files.
 * Uses original-fs to avoid Electron's ASAR virtual-directory patching.
 */
export async function copyRecursive(
  src: string,
  dst: string,
  onProgress: (p: ExtractProgress) => void,
): Promise<void> {
  // First pass — collect file list + total size
  const files: { from: string; to: string; size: number }[] = [];
  const stack: { from: string; to: string }[] = [{ from: src, to: dst }];

  while (stack.length) {
    const cur = stack.pop()!;
    const stat = await ofs.promises.stat(cur.from);

    if (stat.isDirectory()) {
      await ofs.promises.mkdir(cur.to, { recursive: true });
      const entries = await ofs.promises.readdir(cur.from);
      for (const entry of entries) {
        stack.push({
          from: path.join(cur.from, entry),
          to: path.join(cur.to, entry),
        });
      }
    } else if (stat.isFile()) {
      files.push({ from: cur.from, to: cur.to, size: stat.size });
    }
    // skip symlinks and special files
  }

  const total = files.length;
  const bytesTotal = files.reduce((s, f) => s + f.size, 0);
  let done = 0;
  let bytesDone = 0;

  // Second pass — copy with progress (overwrites existing files).
  // Each copy is wrapped in a small retry loop because real-world
  // Windows installs hit transient EBUSY/EPERM/EACCES from AV
  // scanners, the search indexer, or backup software briefly holding
  // a handle. Without a retry, a 200-file payload has a measurable
  // chance of failing mid-extract.
  for (const f of files) {
    await ofs.promises.mkdir(path.dirname(f.to), { recursive: true });
    await copyFileWithRetry(f.from, f.to);
    done++;
    bytesDone += f.size;
    onProgress({ done, total, bytesDone, bytesTotal });
  }
}

/** Codes that warrant a retry — transient handle locks on Windows. */
const RETRYABLE_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ETXTBSY']);

/**
 * Copy with exponential-ish backoff for transient lock errors. We
 * default to 3 attempts (100/500/2000 ms) which covers every AV/indexer
 * race I've seen in the wild without dragging out genuinely broken
 * installs. Non-retryable errors (ENOENT, ENOSPC, etc.) throw on the
 * first attempt so the user gets a fast clear failure.
 *
 * The copy function is injectable so tests can drive deterministic
 * retry behaviour without needing original-fs / a real filesystem.
 */
export async function copyFileWithRetry(
  from: string,
  to: string,
  attempts = 3,
  copyFn: (a: string, b: string) => Promise<void> = (a, b) => ofs.promises.copyFile(a, b),
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<void> {
  const delays = [100, 500, 2000];
  let lastErr: NodeJS.ErrnoException | null = null;
  for (let i = 0; i < attempts; i++) {
    try {
      await copyFn(from, to);
      return;
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (!err.code || !RETRYABLE_CODES.has(err.code)) throw err;
      lastErr = err;
      if (i < attempts - 1) {
        await sleep(delays[i] ?? 2000);
      }
    }
  }
  throw lastErr ?? new Error('copyFile failed after retries');
}

/**
 * Recursively delete a directory. Used by the uninstaller.
 */
export async function removeRecursive(dir: string): Promise<void> {
  await ofs.promises.rm(dir, { recursive: true, force: true });
}
