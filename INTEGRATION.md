# Integration Guide

How to add `painda-wizard` to an existing Electron project — for
example a typical `electron-builder`-based setup like DEVK Management.

## Prerequisites

- Existing Electron app, packaged with `electron-builder` to a `dir`
  target (i.e. you have a `win-unpacked` folder with the `.exe` inside)
- Node 18+ and pnpm/npm

## 3-step migration

### 1. Install

```bash
pnpm add -D @painda/wizard
```

Replace any NSIS/MSI dependencies you can drop:

```jsonc
// package.json
{
  "build": {
    // KEEP: app id, productName, files, asarUnpack, etc.
    // KEEP the win.target as "dir" (or add it). painda-wizard consumes
    // the unpacked output, not the NSIS installer.
    "win": {
      "target": [
        { "target": "dir", "arch": ["x64"] }
      ]
    }
    // REMOVE: "nsis": { ... } block — painda-wizard replaces it.
  }
}
```

### 2. Add a config

```bash
npx painda init
```

This creates `painda.config.ts` and an `installer-assets/` folder.
Move your existing `license_de.txt`, `license_en.txt`, logo into
`installer-assets/` and reference them from the config.

Example for DEVK Management:

```ts
// painda.config.ts
import { defineConfig } from '@painda/wizard';

export default defineConfig({
  app: {
    id: 'com.devk.management',
    name: 'DEVK Management',
    version: '0.3.0',
    publisher: 'Painda Tools',
    publisherUrl: 'https://admin.painda.tools',
    tagline: 'Agentur-Verwaltung mit Lohnsteuer 2026',
  },
  branding: {
    primaryColor: '#00965E',
    accentColor: '#003E6B',
    logo: './public/applogo.png',
    theme: 'dark',
  },
  pages: {
    welcome:  { enabled: true, title: 'Willkommen', subtitle: 'Version 0.3.0' },
    license:  { enabled: true, file: './build/license_de.txt', mustScroll: true },
    privacy:  { enabled: true, file: './build/license_de.txt' },
    options:  { enabled: true, allowChangeInstallPath: true },
    finish:   { runApp: true },
  },
  payload: {
    from: 'dist-electron-bin/win-unpacked',
    executable: 'DEVK Management.exe',
  },
  output: {
    dir: 'dist-installer',
    filename: '${name}-Setup-${version}.exe',
  },
  signing: {
    certificateFile: process.env.PAINDA_CERT,
    certificatePasswordEnv: 'PAINDA_CERT_PASSWORD',
  },
});
```

### 3. Wire your scripts

```jsonc
{
  "scripts": {
    "build:app":        "tsc -b && vite build && tsc -p tsconfig.electron.json",
    "build:dir":        "electron-builder --dir",
    "build:installer":  "painda build",
    "release":          "npm run build:app && npm run build:dir && npm run build:installer"
  }
}
```

`npm run release` now produces a fully-branded `.exe` in
`dist-installer/`.

## What `painda build` does

```
Input:   painda.config.ts + electron-builder dir-output
Step 1:  Validate config + verify payload exists
Step 2:  Stage runtime + payload + brand assets
Step 3:  Inject runtime config
Step 4:  Run electron-builder against the staged runtime
         with the consumer's icon + name + publisher
Step 5:  Code-sign (if configured)
Step 6:  Move EXE to output.dir
```

Result: a single signed `.exe` that, when launched, shows the painda
wizard — Welcome → License → Privacy → Options → Progress → Finish —
themed in your brand colors, with your logo, your text.

## Auto-updates

The painda wizard handles **first install only**. Auto-updates of the
already-installed app keep using `electron-updater` exactly as before
— the wizard is not in the update path.

## Custom branding hooks

For deeper customization, painda exposes optional fields:

```ts
defineConfig({
  // ...
  branding: {
    primaryColor: '#00965E',
    fontFamily: '"Inter", system-ui, sans-serif',
    backgroundImage: './installer-assets/welcome-bg.jpg',
    icon: './installer-assets/installer-icon.ico',
  },
});
```

## Per-project recipe

Drop the same `painda.config.ts` template into every Electron project —
only the `app`, `payload` and `branding` change. Same workflow, same
look-and-feel system, infinite reuse.
