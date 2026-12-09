# painda-wizard

Modular, branded Electron installer for desktop apps. One CLI command,
one config file — replace your NSIS / WiX setup with a wizard you fully
control visually.

## What it is (and isn't)

- **Is**: a drop-in installer for already-built Electron apps. You point
  it at the directory `electron-builder` produced and it wraps the result
  in a single signed `.exe` with a custom-branded multi-page wizard
  (Welcome → License → Privacy → Options → Progress → Finish).
- **Isn't**: a packager. It does NOT build your Electron app — keep
  using `electron-builder`'s `dir` target or any other packager. Painda
  Wizard takes that output and turns it into a polished installer.

## Why use it?

- **Pixel-perfect branding.** Your colors, logo, fonts, animations.
- **One config file.** No XML, no NSIS scripts, no forking.
- **Reusable.** Drop the same package into every desktop project.
- **Modern UX.** Smooth transitions, scroll-to-accept EULA, native dialogs.

## Documentation

- [Getting started](docs/getting-started.md)
- [Configuration reference](docs/configuration.md)
- [CLI reference](docs/cli.md)
- [Installer behavior](docs/installer-behavior.md) — silent install,
  exit codes, registry, uninstall, hooks
- [Native helper status](docs/native-helper.md)

Run the real demo app in [`examples/demo-app`](examples/demo-app) to see
an installer from build to installed app.

## Quick start (3 minutes)

```bash
# 1. Install in your existing Electron project
pnpm add -D @painda/wizard

# 2. Generate a starter config
npx painda init

# 3. Build the installer
npx painda build
```

That's it. The installer EXE lands in `dist-installer/`.

## Architecture

```
@painda/wizard           ← public package (CLI + config schema)
   defineConfig() ─→ painda.config.ts in your project
   painda CLI     ─→ orchestrates the build pipeline

@painda/wizard-runtime   ← private package (the embedded Electron app)
   electron/    main process, install logic
   src/         React wizard UI (Tailwind v4)
```

Consumers never touch the runtime. The CLI stamps the runtime with your
config + branding + payload and produces the final EXE.

## Packages

| Package | Purpose | Visibility |
|---|---|---|
| `@painda/wizard` | CLI + config schema (this is what you install) | public |
| `@painda/wizard-runtime` | Embedded Electron wizard app | private (bundled by the CLI) |

## Status

- [x] Monorepo scaffold
- [x] Config schema + `defineConfig()` helper (`painda.config.ts`)
- [x] Wizard UI: Welcome, License, Privacy, Options, Progress, Finish
- [x] CLI: `init`, `build`, `check`
- [x] Payload extraction with progress, retries and rollback
- [x] Desktop / Start-menu shortcuts
- [x] Add-or-Remove-Programs registration (HKCU or HKLM)
- [x] Code-signing pipeline (PFX + timestamp servers)
- [x] Uninstaller generation with hash check, logged installs
- [x] Silent mode (`/S`, `/D=`), MSI-style exit codes
- [x] Maintenance mode (reinstall / repair / uninstall)
- [x] Update mode for `electron-updater`
- [x] Pre / post-install PowerShell hooks
- [x] Per-user and per-machine installs
- [x] CI (typecheck, tests, Go tests, Windows build, CLI smoke)
- [x] Docs in [`docs/`](docs/README.md) and a real demo app in
      [`examples/demo-app`](examples/demo-app)
- [ ] macOS / Linux targets
- [ ] `painda-helper` executable (Go copy library exists under `native/`)

## License

MIT
