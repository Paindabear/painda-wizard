import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/**/*.test.ts',
      'src/**/*.test.tsx',
      'electron/**/*.test.ts',
    ],
    // The runtime targets Windows; many fixtures use backslash paths.
    // Tests should run on Linux CI too — guard OS-specific assertions
    // with `if (process.platform === 'win32')`.
    testTimeout: 10_000,
  },
});
