import { z } from 'zod';

/**
 * Painda Wizard config schema.
 *
 * Use `defineConfig()` from `@painda/wizard` in your `painda.config.ts` so
 * you get full TypeScript autocomplete and validation:
 *
 * ```ts
 * import { defineConfig } from '@painda/wizard';
 *
 * export default defineConfig({
 *   app: { id: 'com.example.app', name: 'Example', version: '1.0.0' },
 *   payload: { from: 'dist-electron-bin/win-unpacked', executable: 'Example.exe' },
 * });
 * ```
 */

const colorHex = z.string().regex(/^#([0-9a-fA-F]{3}){1,2}$/, 'expected hex color like #00965E');

const appSchema = z.object({
  /** Reverse-DNS app id, e.g. `com.devk.management`. Used for install dir + registry keys. */
  id: z.string().min(1).regex(/^[a-z0-9.-]+$/i, 'app.id must be alphanumeric, dots and dashes only'),
  /** Display name, e.g. "DEVK Management". */
  name: z.string().min(1),
  /** Semantic version, e.g. "1.0.0". */
  version: z.string().min(1),
  /** Publisher name shown in Add/Remove Programs and certs. */
  publisher: z.string().min(1).default('Unknown Publisher'),
  /** Optional publisher website (rendered as link in Finish page). */
  publisherUrl: z.string().url().optional(),
  /** Optional one-line tagline shown on Welcome page. */
  tagline: z.string().optional(),
});

const brandingSchema = z.object({
  /** Primary brand color (buttons, accents). Default: indigo. */
  primaryColor: colorHex.default('#4f46e5'),
  /** Optional secondary accent color. */
  accentColor: colorHex.optional(),
  /** Path to a square PNG (≥ 256×256) shown in the wizard header. */
  logo: z.string().optional(),
  /** Path to an optional sidebar/welcome background image. */
  backgroundImage: z.string().optional(),
  /** Path to a custom .ico for the installer EXE itself. */
  icon: z.string().optional(),
  /** Font family CSS value. Default: system stack. */
  fontFamily: z.string().optional(),
  /** Visual mode for the wizard. */
  theme: z.enum(['light', 'dark', 'auto']).default('auto'),
});

const pagesSchema = z.object({
  welcome: z.object({
    enabled: z.boolean().default(true),
    title: z.string().optional(),
    subtitle: z.string().optional(),
    body: z.string().optional(),
  }).default({}),
  license: z.object({
    enabled: z.boolean().default(true),
    /** Path to a .txt or .md file with the license / terms of service text. */
    file: z.string(),
    /** Require the user to scroll to the bottom before accepting? */
    mustScroll: z.boolean().default(false),
  }).optional(),
  privacy: z.object({
    enabled: z.boolean().default(true),
    /** Path to a .txt or .md file with the privacy policy. */
    file: z.string(),
  }).optional(),
  options: z.object({
    enabled: z.boolean().default(true),
    /** Allow the user to change the install location? */
    allowChangeInstallPath: z.boolean().default(true),
    /** Default install dir, with `${appId}` and `${appName}` substitution.
     *  Example: `${LOCALAPPDATA}/Programs/${appId}` (default).
     *  Tokens: ${LOCALAPPDATA}, ${PROGRAMFILES}, ${appId}, ${appName}. */
    defaultPath: z.string().default('${LOCALAPPDATA}/Programs/${appId}'),
    /**
     * Install scope:
     *   - `'per-user'` (default) — installs to %LOCALAPPDATA%, registers
     *     under HKCU. No admin rights needed; only this user sees the
     *     app in Add/Remove Programs.
     *   - `'per-machine'` — installs to %PROGRAMFILES%, registers under
     *     HKLM. Requires UAC elevation; visible to all users on the
     *     machine. The wizard EXE manifest is built with
     *     requestedExecutionLevel=requireAdministrator.
     */
    installMode: z.enum(['per-user', 'per-machine']).default('per-user'),
    /** Pre-checked checkboxes on this page. */
    desktopShortcut: z.boolean().default(true),
    startMenuShortcut: z.boolean().default(true),
    launchOnStartup: z.boolean().default(false),
  }).default({}),
  finish: z.object({
    runApp: z.boolean().default(true),
    /** Optional links shown on the finish page. */
    links: z.array(z.object({
      label: z.string(),
      url: z.string().url(),
    })).optional(),
  }).default({}),
});

const payloadSchema = z.object({
  /** Path to the directory containing the already-built app
   *  (typically electron-builder's `win-unpacked` output). */
  from: z.string().min(1),
  /** Relative path to the main executable inside `from`. */
  executable: z.string().min(1),
  /** Optional: file glob patterns to exclude when packaging. */
  exclude: z.array(z.string()).optional(),
});

const outputSchema = z.object({
  /** Output directory for the produced installer. Default: `dist-installer`. */
  dir: z.string().default('dist-installer'),
  /** Filename template. Tokens: ${name}, ${version}, ${arch}. */
  filename: z.string().default('${name}-Setup-${version}.exe'),
  /** Target architecture. Default: x64. */
  arch: z.enum(['x64', 'arm64']).default('x64'),
});

const signingSchema = z.object({
  /** Path to a .pfx code-signing certificate. */
  certificateFile: z.string().optional(),
  /** Password for the certificate (use env var, never hard-code). */
  certificatePasswordEnv: z.string().default('PAINDA_CERT_PASSWORD'),
  /** Optional timestamp server URL. */
  timestampUrl: z.string().url().default('http://timestamp.digicert.com'),
}).optional();

const hooksSchema = z.object({
  /**
   * Path to a PowerShell script (`*.ps1`), relative to the project root,
   * executed BEFORE the payload is copied to the install dir.
   *
   * The script runs with:
   *   - cwd = the install dir (already created at this point)
   *   - env vars: `PAINDA_INSTALL_PATH`, `PAINDA_APP_ID`, `PAINDA_APP_VERSION`,
   *     `PAINDA_APP_NAME`, `PAINDA_PHASE=preInstall`
   * If the script exits with a non-zero code, installation is aborted
   * and rolled back.
   */
  preInstall: z.string().optional(),
  /**
   * Path to a PowerShell script (`*.ps1`), relative to the project root,
   * executed AFTER the install verification step (i.e. exe present),
   * before the wizard reports success.
   *
   * Same env vars as preInstall but with `PAINDA_PHASE=postInstall`.
   * If the script exits non-zero, the install is still considered
   * successful — a warning is logged and surfaced in the UI. Use the
   * postInstall hook for tasks like installing VC++ redist, registering
   * file associations, or first-run setup.
   */
  postInstall: z.string().optional(),
}).optional();

export const paindaConfigSchema = z.object({
  app: appSchema,
  branding: brandingSchema.default({}),
  pages: pagesSchema.default({}),
  payload: payloadSchema,
  output: outputSchema.default({}),
  signing: signingSchema,
  hooks: hooksSchema,
});

export type PaindaConfigInput = z.input<typeof paindaConfigSchema>;
export type PaindaConfig = z.output<typeof paindaConfigSchema>;

/**
 * Identity helper that gives you full type-checking and autocomplete
 * for `painda.config.ts`. The returned value is the *unparsed* input;
 * the CLI parses & validates it via the zod schema at build time.
 */
export function defineConfig(config: PaindaConfigInput): PaindaConfigInput {
  return config;
}

/**
 * Error thrown by `parseConfig` when validation fails. The `.message`
 * is already formatted for direct printing — one line per invalid
 * field, in the form `path.to.field: <reason>`. Distinct error type so
 * the CLI can suppress its stack trace.
 */
export class PaindaConfigError extends Error {
  constructor(public issues: readonly { path: string; message: string }[]) {
    const body = issues
      .map((i) => `  ${i.path || '(root)'}: ${i.message}`)
      .join('\n');
    super(`Config invalid:\n${body}`);
    this.name = 'PaindaConfigError';
  }
}

/** Parses + validates a config object, throwing on schema errors. */
export function parseConfig(input: unknown): PaindaConfig {
  const result = paindaConfigSchema.safeParse(input);
  if (result.success) return result.data;
  const issues = result.error.issues.map((i) => ({
    path: i.path.map(String).join('.'),
    message: i.message,
  }));
  throw new PaindaConfigError(issues);
}
