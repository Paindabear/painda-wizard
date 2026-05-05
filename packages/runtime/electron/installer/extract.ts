import * as path from 'path';

// Use original-fs to bypass Electron's ASAR patching.
// Without this, ANY path ending in ".asar" is treated as a virtual directory,
// causing fs.stat() to report app.asar (inside the payload) as a directory
// and mkdir() to fail with EEXIST when trying to copy it.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ofs: typeof import('fs') = require('original-fs');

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

  // Second pass — copy with progress (overwrites existing files)
  for (const f of files) {
    await ofs.promises.mkdir(path.dirname(f.to), { recursive: true });
    await ofs.promises.copyFile(f.from, f.to);
    done++;
    bytesDone += f.size;
    onProgress({ done, total, bytesDone, bytesTotal });
  }
}

/**
 * Recursively delete a directory. Used by the uninstaller.
 */
export async function removeRecursive(dir: string): Promise<void> {
  await ofs.promises.rm(dir, { recursive: true, force: true });
}
