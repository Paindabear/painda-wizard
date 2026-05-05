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
- [x] Config schema + `defineConfig()` helper
- [x] Wizard UI with all 5 pages
- [x] CLI shell
- [ ] Payload extraction + install logic
- [ ] Shortcut + Add-or-Remove-Programs registration
- [ ] Code-signing pipeline
- [ ] Uninstaller generation
- [ ] macOS / Linux targets

## License

MIT
