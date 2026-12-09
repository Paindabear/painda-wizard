import { existsSync, mkdirSync, writeFileSync, cpSync, rmSync, statSync, readdirSync, renameSync } from 'node:fs';
import { resolve, dirname, join, isAbsolute, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import kleur from 'kleur';
import { build as electronBuilderBuild, Platform, Arch, type Configuration } from 'electron-builder';
import type { PaindaConfig } from './config.js';

export interface BuildOptions {
  config: PaindaConfig;
  rootDir: string;
  /** Verbose logging? */
  verbose?: boolean;
}

export interface BuildResult {
  installerPath: string;
  size: number;
  durationMs: number;
}

/**
 * Build pipeline:
 *
 *   1. Validate inputs
 *   2. Resolve & verify the runtime is built
 *   3. Stage consumer-specific extra-resources to a temp dir
 *      (payload + license/privacy/logo assets + runtime config)
 *   4. Invoke electron-builder against the runtime package dir,
 *      passing the staged extra-resources by absolute path
 *   5. Move the resulting EXE to the configured output path
 *
 * No symlinks, no node_modules duplication — electron-builder uses
 * the runtime's own node_modules in place. Consumer projects don't
 * need to install Electron or electron-builder themselves.
 */
export async function build(options: BuildOptions): Promise<BuildResult> {
  if (process.platform !== 'win32') {
    throw new Error(
      `painda build only runs on Windows (got platform: ${process.platform}). ` +
      'Cross-compilation is not supported — see README for the list of Windows-only features.',
    );
  }

  const t0 = Date.now();
  const { config, rootDir, verbose } = options;
  const log = (msg: string) => console.log(kleur.gray('  ›'), msg);

  // ---- 1. Validate inputs ----
  const payloadAbs = resolveRel(rootDir, config.payload.from);
  if (!existsSync(payloadAbs)) throw new Error(`payload.from does not exist: ${payloadAbs}`);
  const exeAbs = join(payloadAbs, config.payload.executable);
  if (!existsSync(exeAbs)) throw new Error(`payload.executable not found: ${exeAbs}`);

  const licenseFile = config.pages.license?.enabled ? resolveRel(rootDir, config.pages.license.file) : null;
  if (licenseFile && !existsSync(licenseFile)) throw new Error(`pages.license.file not found: ${licenseFile}`);
  const privacyFile = config.pages.privacy?.enabled ? resolveRel(rootDir, config.pages.privacy.file) : null;
  if (privacyFile && !existsSync(privacyFile)) throw new Error(`pages.privacy.file not found: ${privacyFile}`);
  const logoFile = config.branding.logo ? resolveRel(rootDir, config.branding.logo) : null;
  if (logoFile && !existsSync(logoFile)) throw new Error(`branding.logo not found: ${logoFile}`);

  const preHookFile = config.hooks?.preInstall ? resolveRel(rootDir, config.hooks.preInstall) : null;
  if (preHookFile && !existsSync(preHookFile)) {
    throw new Error(`hooks.preInstall not found: ${preHookFile}`);
  }
  if (preHookFile && extname(preHookFile).toLowerCase() !== '.ps1') {
    throw new Error(`hooks.preInstall must be a .ps1 script (got: ${preHookFile})`);
  }
  const postHookFile = config.hooks?.postInstall ? resolveRel(rootDir, config.hooks.postInstall) : null;
  if (postHookFile && !existsSync(postHookFile)) {
    throw new Error(`hooks.postInstall not found: ${postHookFile}`);
  }
  if (postHookFile && extname(postHookFile).toLowerCase() !== '.ps1') {
    throw new Error(`hooks.postInstall must be a .ps1 script (got: ${postHookFile})`);
  }

  log(kleur.green('✓') + ' inputs validated');

  // ---- 2. Resolve runtime ----
  const runtimeRoot = resolveRuntimeRoot();
  const runtimeDist = join(runtimeRoot, 'dist');
  if (!existsSync(runtimeDist)) {
    throw new Error(
      `painda runtime not built at ${runtimeDist}. ` +
      `Run \`npm run build -w @painda/wizard-runtime\` first.`
    );
  }
  log(`runtime: ${kleur.dim(runtimeRoot)}`);

  // ---- 3. Stage extraResources ----
  // We use a temp dir outside both the runtime and consumer repos so
  // electron-builder's auto-discovery never sees stray files.
  const stageDir = join(tmpdir(), `painda-${config.app.id}-${Date.now()}`);
  mkdirSync(stageDir, { recursive: true });
  const stagePayload = join(stageDir, 'payload');
  const stageAssets = join(stageDir, 'assets');
  cpSync(payloadAbs, stagePayload, { recursive: true });
  mkdirSync(stageAssets, { recursive: true });
  if (logoFile) cpSync(logoFile, join(stageAssets, 'logo' + extname(logoFile)));
  if (config.branding.backgroundImage) {
    const src = resolveRel(rootDir, config.branding.backgroundImage);
    cpSync(src, join(stageAssets, 'background' + extname(src)));
  }
  if (licenseFile) cpSync(licenseFile, join(stageAssets, 'license' + extname(licenseFile)));
  if (privacyFile) cpSync(privacyFile, join(stageAssets, 'privacy' + extname(privacyFile)));

  // Stage hook scripts under resources/hooks/. We always use the
  // canonical filenames `preInstall.ps1` / `postInstall.ps1` regardless
  // of the source filename so the runtime can locate them without
  // re-reading the config path.
  const stageHooks = join(stageDir, 'hooks');
  const stagedConfig: typeof config = JSON.parse(JSON.stringify(config));
  if (preHookFile || postHookFile) {
    mkdirSync(stageHooks, { recursive: true });
    if (preHookFile) {
      cpSync(preHookFile, join(stageHooks, 'preInstall.ps1'));
      stagedConfig.hooks = { ...stagedConfig.hooks, preInstall: 'preInstall.ps1' };
    }
    if (postHookFile) {
      cpSync(postHookFile, join(stageHooks, 'postInstall.ps1'));
      stagedConfig.hooks = { ...stagedConfig.hooks, postInstall: 'postInstall.ps1' };
    }
  }
  writeFileSync(join(stageDir, 'painda.runtime-config.json'), JSON.stringify(stagedConfig, null, 2), 'utf-8');

  log(`staged extra resources (payload ${kleur.dim(formatBytes(dirSize(stagePayload)))})`);

  // ---- 4. Electron-builder config ----
  const filename = applyTemplate(config.output.filename, {
    name: config.app.name.replace(/\s+/g, '-'),
    version: config.app.version,
    arch: config.output.arch,
  });
  const outDir = resolveRel(rootDir, config.output.dir);
  mkdirSync(outDir, { recursive: true });

  const builderOutDir = join(stageDir, '_out');

  const builderConfig: Configuration = {
    appId: `painda.installer.${config.app.id}`,
    productName: `${config.app.name} Setup`,
    copyright: `${new Date().getFullYear()} ${config.app.publisher}`,
    directories: {
      app: runtimeRoot,
      output: builderOutDir,
    },
    files: [
      'dist/**/*',
      'package.json',
      '!**/node_modules/*/{CHANGELOG.md,README.md,readme.md,*.test.js}',
      '!**/node_modules/.bin',
    ],
    extraResources: [
      { from: stagePayload, to: 'payload' },
      { from: stageAssets, to: 'assets' },
      { from: join(stageDir, 'painda.runtime-config.json'), to: 'painda.runtime-config.json' },
      ...((preHookFile || postHookFile) ? [{ from: stageHooks, to: 'hooks' } as const] : []),
    ],
    asar: true,
    compression: 'normal',
    win: {
      target: [{ target: 'portable', arch: [config.output.arch] }],
      ...(config.branding.icon && { icon: resolveRel(rootDir, config.branding.icon) }),
      artifactName: filename,
      // rcedit sets the exe icon and version strings, but it downloads the
      // winCodeSign bundle first. That bundle contains macOS symlinks, and
      // 7-Zip cannot create them on Windows without symlink permission, so
      // packaging stops with "Cannot create symbolic link". Opt out when
      // that happens; the installer still builds, without custom exe metadata.
      ...(process.env.PAINDA_SKIP_EXE_EDIT === '1' && { signAndEditExecutable: false }),
      // Per-machine installs need admin to write HKLM and Program Files.
      // The OS reads this from the EXE manifest and pops UAC on launch.
      // Per-user installs run as the invoking user — no UAC prompt.
      requestedExecutionLevel:
        config.pages.options.installMode === 'per-machine'
          ? 'requireAdministrator'
          : 'asInvoker',
    },
    portable: { artifactName: filename },
    publish: null,
    nodeGypRebuild: false,
    buildDependenciesFromSource: false,
    npmRebuild: false,
  };

  // Code signing (opt-in)
  //
  // electron-builder picks up the certificate via env vars (CSC_LINK +
  // CSC_KEY_PASSWORD), but the timestamp server has to be set on the
  // win config — there is no env-var equivalent. We set both
  // `rfc3161TimeStampServer` (modern, RFC 3161, used by signtool /tr)
  // and `timeStampServer` (legacy /t flag) so older signtool builds in
  // CI runners still benefit. Without a timestamp the signature
  // expires when the certificate does, so this matters for long-lived
  // installers.
  if (config.signing?.certificateFile) {
    const certPath = resolveRel(rootDir, config.signing.certificateFile);
    if (existsSync(certPath)) {
      process.env.CSC_LINK = certPath;
      const passEnv = config.signing.certificatePasswordEnv;
      const passVal = passEnv ? process.env[passEnv] : undefined;
      if (passVal) {
        process.env.CSC_KEY_PASSWORD = passVal;
      } else if (passEnv) {
        log(
          kleur.yellow('⚠') +
            ` env var ${kleur.bold(passEnv)} is empty — signing will fail or produce an unsigned artifact. ` +
            `Set it before running painda build.`,
        );
      }

      const timestampUrl = config.signing.timestampUrl;
      // electron-builder 26+ moved the legacy `rfc3161TimeStampServer`
      // and `timeStampServer` keys onto a nested `signtoolOptions`
      // object on win. The `Configuration.win` type is Readonly, so we
      // assign through a mutable view since we own the literal above.
      (builderConfig as { win: NonNullable<Configuration['win']> }).win = {
        ...builderConfig.win,
        signtoolOptions: {
          ...builderConfig.win?.signtoolOptions,
          rfc3161TimeStampServer: timestampUrl,
          timeStampServer: timestampUrl,
          signingHashAlgorithms: ['sha256'],
        },
      };

      log(`code signing enabled (cert: ${kleur.dim(certPath)})`);
      log(`timestamp server: ${kleur.dim(timestampUrl)}`);
    } else {
      log(kleur.yellow('⚠') + ` certificate not found at ${certPath}, skipping signing`);
    }
  }

  // ---- 5. Run electron-builder ----
  log('invoking electron-builder...');
  const t1 = Date.now();

  // Wrapper for non-fatal cleanup so we surface the cause in verbose
  // mode. A silent rmSync that fails (e.g. %TEMP% full or a stale
  // process holding a handle) used to make follow-up builds fail with
  // "stage dir already exists" with no clue why — `--verbose` now
  // shows the underlying errno.
  const safeRm = (p: string, label: string): void => {
    try {
      rmSync(p, { recursive: true, force: true });
    } catch (e) {
      if (verbose) {
        const err = e as NodeJS.ErrnoException;
        log(kleur.yellow('⚠') + ` cleanup failed (${label}): ${err.code ?? err.message}`);
      }
    }
  };

  let artifacts: string[];
  try {
    artifacts = await electronBuilderBuild({
      targets: Platform.WINDOWS.createTarget(
        'portable',
        config.output.arch === 'arm64' ? Arch.arm64 : Arch.x64,
      ),
      config: builderConfig,
    });
  } catch (e) {
    // Always clean up the stage dir — even on failure — to avoid filling %TEMP%
    safeRm(stageDir, 'stage dir');
    throw e;
  }

  log(`electron-builder finished in ${kleur.dim(((Date.now() - t1) / 1000).toFixed(1) + 's')}`);

  if (verbose) console.log(artifacts);

  const exeArtifact = artifacts.find(a => a.endsWith('.exe'));
  if (!exeArtifact) {
    safeRm(stageDir, 'stage dir');
    throw new Error('electron-builder did not produce an .exe artifact');
  }

  // ---- 6. Copy output (overwrite in place) ----
  const finalPath = join(outDir, filename);

  // Strategy:
  //  1. Try Node cpSync (works when dest is not locked)
  //  2. Try PowerShell Copy-Item -Force (works when Explorer has the folder open)
  //  3. Rename dest out of the way, then cpSync
  const tryCopy = (): void => {
    try {
      cpSync(exeArtifact, finalPath);
      return;
    } catch { /* try next */ }

    // PowerShell handles Explorer-locked files. Both paths are
    // embedded as PS single-quoted literals — any single quotes inside
    // the path itself are doubled, which is PowerShell's escape rule
    // for single-quoted strings. This blocks command injection via a
    // crafted output filename or path.
    const psQ = (s: string) => `'${s.replace(/'/g, "''")}'`;
    try {
      execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-Command',
        `Copy-Item -LiteralPath ${psQ(exeArtifact)} -Destination ${psQ(finalPath)} -Force`,
      ], { windowsHide: true });
      return;
    } catch { /* try next */ }

    // Last resort: park the old file, copy fresh, delete parked
    const parked = finalPath + '.__old__';
    safeRm(parked, 'stale __old__');
    renameSync(finalPath, parked);   // moves, not copies — works even if open for read
    cpSync(exeArtifact, finalPath);
    safeRm(parked, 'parked __old__');
  };

  try {
    tryCopy();
  } catch (e) {
    safeRm(stageDir, 'stage dir');
    throw e;
  }

  // Always clean up the stage dir after a successful copy
  safeRm(stageDir, 'stage dir');

  return {
    installerPath: finalPath,
    size: statSync(finalPath).size,
    durationMs: Date.now() - t0,
  };
}

// ---------------------------------------------------------------------------

function resolveRel(rootDir: string, p: string): string {
  return isAbsolute(p) ? p : resolve(rootDir, p);
}

function applyTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\$\{(\w+)\}/g, (_, k) => vars[k] ?? `\${${k}}`);
}

function dirSize(p: string): number {
  let total = 0;
  const stack = [p];
  while (stack.length) {
    const cur = stack.pop()!;
    try {
      const st = statSync(cur);
      if (st.isDirectory()) for (const child of readdirSync(cur)) stack.push(join(cur, child));
      else total += st.size;
    } catch { /* ignore */ }
  }
  return total;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function resolveRuntimeRoot(): string {
  const here = fileURLToPath(import.meta.url);

  // 1. Bundled path — always present after `npm install @painda/wizard`
  //    dist/build.js is at <package>/dist/build.js → ../bundled-runtime
  const bundled = resolve(dirname(here), '..', 'bundled-runtime');
  if (existsSync(join(bundled, 'package.json')) && existsSync(join(bundled, 'dist'))) {
    return bundled;
  }

  // 2. Monorepo development — sibling packages/runtime next to packages/wizard
  let dir = dirname(here); // starts at packages/wizard/dist
  for (let i = 0; i < 6; i++) {
    const sibling = join(dir, '..', 'runtime');
    if (existsSync(join(sibling, 'package.json')) && existsSync(join(sibling, 'dist'))) return sibling;
    const next = dirname(dir);
    if (next === dir) break;
    dir = next;
  }

  throw new Error(
    'painda: could not locate the runtime.\n' +
    '  – npm install: bundled-runtime missing from the @painda/wizard package (file may be corrupt).\n' +
    '  – Monorepo dev: run `npm run build -w @painda/wizard-runtime` first.\n' +
    `  Expected bundled runtime at: ${bundled}`,
  );
}

