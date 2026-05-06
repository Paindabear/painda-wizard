import { describe, it, expect, vi } from 'vitest';
import { copyFileWithRetry } from './extract';

const ebusy = (): NodeJS.ErrnoException => Object.assign(new Error('busy'), { code: 'EBUSY' as const });
const enoent = (): NodeJS.ErrnoException => Object.assign(new Error('not found'), { code: 'ENOENT' as const });

describe('copyFileWithRetry', () => {
  it('succeeds on the first attempt for healthy copies', async () => {
    const copy = vi.fn().mockResolvedValue(undefined);
    const sleep = vi.fn().mockResolvedValue(undefined);
    await copyFileWithRetry('a', 'b', 3, copy, sleep);
    expect(copy).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('retries on transient EBUSY and eventually succeeds', async () => {
    const copy = vi.fn()
      .mockRejectedValueOnce(ebusy())
      .mockRejectedValueOnce(ebusy())
      .mockResolvedValueOnce(undefined);
    const sleep = vi.fn().mockResolvedValue(undefined);
    await copyFileWithRetry('a', 'b', 3, copy, sleep);
    expect(copy).toHaveBeenCalledTimes(3);
    // Slept twice between the 3 attempts (100 ms, then 500 ms).
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenNthCalledWith(1, 100);
    expect(sleep).toHaveBeenNthCalledWith(2, 500);
  });

  it('throws the last EBUSY after exhausting attempts', async () => {
    const copy = vi.fn().mockRejectedValue(ebusy());
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(copyFileWithRetry('a', 'b', 3, copy, sleep)).rejects.toThrow(/busy/i);
    expect(copy).toHaveBeenCalledTimes(3);
  });

  it('does NOT retry non-transient errors (ENOENT)', async () => {
    const copy = vi.fn().mockRejectedValue(enoent());
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(copyFileWithRetry('a', 'b', 3, copy, sleep)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(copy).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('treats EPERM and EACCES as retryable', async () => {
    for (const code of ['EPERM', 'EACCES'] as const) {
      const copy = vi.fn()
        .mockRejectedValueOnce(Object.assign(new Error('locked'), { code }))
        .mockResolvedValueOnce(undefined);
      const sleep = vi.fn().mockResolvedValue(undefined);
      await copyFileWithRetry('a', 'b', 3, copy, sleep);
      expect(copy).toHaveBeenCalledTimes(2);
    }
  });
});
