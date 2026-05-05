#!/usr/bin/env node
import { Command } from 'commander';
import kleur from 'kleur';
import { resolve, dirname } from 'node:path';
import { existsSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './loadConfig.js';
import { build } from './build.js';

// Read version dynamically from package.json
const _require = createRequire(import.meta.url);
const { version } = _require('../package.json') as { version: string };

const program = new Command()
  .name('painda')
  .description('Modular Electron installer wizard')
  .version(version);

// ---- painda init ----
program
  .command('init')
  .description('Scaffold painda.config.ts and wire up package.json scripts')
  .option('-f, --force', 'overwrite existing config', false)
  .option('--no-scripts', 'skip injecting scripts into package.json')
  .action((opts: { force: boolean; scripts: boolean }) => {
    const cwd    = process.cwd();
    const target = resolve(cwd, 'painda.config.ts');

    if (existsSync(target) && !opts.force) {
      console.error(kleur.red('✗'), `painda.config.ts already exists. Use --force to overwrite.`);
      process.exit(1);
    }

    writeFileSync(target, STARTER_CONFIG, 'utf-8');
    mkdirSync(resolve(cwd, 'installer-assets'), { recursive: true });
    console.log(kleur.green('✓'), 'Created', kleur.cyan('painda.config.ts'));
    console.log(kleur.green('✓'), 'Created', kleur.cyan('installer-assets/'));

    // Inject build:installer script into package.json
    if (opts.scripts) {
      const pkgPath = resolve(cwd, 'package.json');
      if (existsSync(pkgPath)) {
        injectScripts(pkgPath);
      }
    }

    console.log();
    console.log(kleur.bold('Next steps:'));
    console.log(kleur.gray('  1.'), 'Edit', kleur.cyan('painda.config.ts'),
      kleur.gray('— set app.id, app.name, payload.from'));
    console.log(kleur.gray('  2.'), 'Drop your logo into', kleur.cyan('installer-assets/logo.png'));
    console.log(kleur.gray('  3.'), 'Build your Electron app:', kleur.cyan('electron-builder --dir'));
    console.log(kleur.gray('  4.'), 'Run', kleur.cyan('npx painda build'),
      kleur.gray('or'), kleur.cyan('npm run build:installer'));
  });

// ---- painda build ----
program
  .command('build')
  .description('Build the installer EXE from your config')
  .option('-c, --config <path>', 'path to config file or directory', process.cwd())
  .option('-v, --verbose', 'verbose logging', false)
  .action(async (opts: { config: string; verbose: boolean }) => {
    const t0 = Date.now();
    console.log(kleur.bold().cyan('painda-wizard'), kleur.dim('build'));

    let loaded;
    try {
      loaded = await loadConfig(opts.config);
    } catch (e) {
      console.error(kleur.red('✗'), (e as Error).message);
      process.exit(1);
    }

    console.log(kleur.gray('  config:'), loaded.configPath);
    console.log(kleur.gray('  app:   '), `${loaded.config.app.name} ${loaded.config.app.version}`);

    try {
      const result = await build({
        config: loaded.config,
        rootDir: loaded.rootDir,
        verbose: opts.verbose,
      });
      const dt = ((Date.now() - t0) / 1000).toFixed(1);
      console.log();
      console.log(kleur.green('✓'), kleur.bold('Built'), kleur.cyan(result.installerPath));
      console.log(kleur.gray(`  ${dt}s`));
    } catch (e) {
      console.error();
      console.error(kleur.red('✗'), kleur.bold('Build failed'));
      console.error(' ', (e as Error).message);
      if (opts.verbose && e instanceof Error && e.stack) console.error(e.stack);
      process.exit(1);
    }
  });

// ---- painda check ----
program
  .command('check')
  .description('Validate the painda config without building')
  .option('-c, --config <path>', 'path to config file or directory', process.cwd())
  .action(async (opts: { config: string }) => {
    try {
      const loaded = await loadConfig(opts.config);
      console.log(kleur.green('✓'), 'config valid');
      console.log(kleur.gray('  app:    '), `${loaded.config.app.name} ${loaded.config.app.version}`);
      console.log(kleur.gray('  payload:'), loaded.config.payload.from);
      console.log(kleur.gray('  output: '), `${loaded.config.output.dir}/${loaded.config.output.filename}`);
    } catch (e) {
      console.error(kleur.red('✗'), (e as Error).message);
      process.exit(1);
    }
  });

program.parseAsync(process.argv).catch((e) => {
  console.error(kleur.red('fatal:'), (e as Error).message);
  process.exit(1);
});

// ---------------------------------------------------------------------------

function injectScripts(pkgPath: string): void {
  let raw: string;
  try {
    raw = readFileSync(pkgPath, 'utf-8');
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    console.log(
      kleur.yellow('⚠'),
      `Could not read package.json (${err.code ?? err.message}) — skipped`,
    );
    return;
  }

  let pkg: { scripts?: Record<string, string> };
  try {
    pkg = JSON.parse(raw) as { scripts?: Record<string, string> };
  } catch (e) {
    console.log(
      kleur.yellow('⚠'),
      `package.json contains invalid JSON: ${(e as Error).message} — skipped`,
    );
    return;
  }

  pkg.scripts ??= {};
  const toAdd: Record<string, string> = {
    'build:installer': 'painda build',
  };
  const added: string[] = [];
  for (const [name, cmd] of Object.entries(toAdd)) {
    if (!pkg.scripts![name]) {
      pkg.scripts![name] = cmd;
      added.push(name);
    }
  }

  if (added.length === 0) {
    console.log(kleur.gray('  package.json scripts already present — skipped'));
    return;
  }

  try {
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');
    console.log(
      kleur.green('✓'),
      'Added scripts to package.json:',
      added.map(s => kleur.cyan(s)).join(', '),
    );
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    console.log(
      kleur.yellow('⚠'),
      `Could not write package.json (${err.code ?? err.message}) — skipped`,
    );
  }
}

const STARTER_CONFIG = `import { defineConfig } from '@painda/wizard';

export default defineConfig({
  app: {
    // Reverse-DNS identifier — used for registry keys and install path.
    id: 'com.example.myapp',
    name: 'My App',
    version: '1.0.0',
    publisher: 'Acme Inc.',
    publisherUrl: 'https://example.com',
    // One-liner shown on the Welcome page below the app name.
    tagline: 'A tagline shown on the welcome screen',
  },

  branding: {
    primaryColor: '#4f46e5',
    // logo: './installer-assets/logo.png',  // square PNG ≥ 256×256
    // icon: './installer-assets/icon.png',  // used as the .exe icon
    theme: 'auto',                            // 'light' | 'dark' | 'auto'
  },

  pages: {
    welcome: {
      title: 'Welcome',
      subtitle: 'Version 1.0.0',
      body: 'This wizard will install My App on your computer.',
    },

    // Uncomment to require license acceptance:
    // license: {
    //   file: './installer-assets/license.txt',
    //   mustScroll: true,
    // },

    // Uncomment to show a privacy policy page:
    // privacy: {
    //   file: './installer-assets/privacy.txt',
    // },

    options: {
      allowChangeInstallPath: true,
      defaultPath: '\${LOCALAPPDATA}\\\\My App',
      desktopShortcut: true,
      startMenuShortcut: true,
    },

    finish: {
      runApp: true,
      // links: [{ label: 'Documentation', url: 'https://example.com/docs' }],
    },
  },

  payload: {
    // Point this at the directory electron-builder produced when run with
    // target "dir" (--dir flag). Typically dist-electron-bin/win-unpacked.
    // Run: electron-builder --dir
    from: 'dist-electron-bin/win-unpacked',

    // The .exe filename inside that directory (case-sensitive).
    executable: 'My App.exe',
  },

  output: {
    dir: 'dist-installer',
    filename: '\${name}-Setup-\${version}.exe',
  },
});
`;
