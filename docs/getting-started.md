# Getting started

painda-wizard turns an unpacked Electron app into a branded Windows
installer `.exe`. It does not package your app. Keep using
`electron-builder` with the `dir` target, then run `painda build`.

## Requirements

- Windows (the installer build and the wizard UI are Windows-only today)
- Node.js 18 or newer
- An Electron app already built with `electron-builder --dir`

## 1. Install painda-wizard

```bash
npm install -D @painda/wizard
```

## 2. Create a config

```bash
npx painda init
```

This creates:

- `painda.config.ts` — the installer config
- `installer-assets/` — put your logo, license and privacy files here
- a `build:installer` script in your `package.json`

`npx painda init --force` overwrites an existing config.
`npx painda init --no-scripts` skips the `package.json` change.

## 3. Build your app as a directory

In your `package.json`:

```json
{
  "build": {
    "appId": "com.acme.myapp",
    "win": {
      "target": [{ "target": "dir", "arch": ["x64"] }]
    }
  }
}
```

```bash
npx electron-builder --dir
```

The output is normally `dist/win-unpacked/` (or the `directories.output`
folder you set in the electron-builder config). It contains your app
`.exe` and a `resources/` folder.

> Remove any `nsis` block from your electron-builder config. painda
> replaces NSIS.

## 4. Point the config at the payload

```ts
import { defineConfig } from '@painda/wizard';

export default defineConfig({
  app: {
    id: 'com.acme.myapp',
    name: 'My App',
    version: '1.0.0',
    publisher: 'Acme Inc.',
  },
  branding: {
    primaryColor: '#2563eb',
    logo: './installer-assets/logo.png',
    theme: 'dark',
  },
  payload: {
    from: 'dist/win-unpacked',
    executable: 'My App.exe',
  },
  output: {
    dir: 'dist-installer',
    filename: '${name}-Setup-${version}.exe',
  },
});
```

`payload.executable` must match the `.exe` name inside `from`,
including case.

## 5. Build the installer

```bash
npx painda build
```

The result lands in `dist-installer/`, for example
`My-App-Setup-1.0.0.exe`. Run it to see the wizard:
Welcome → License → Privacy → Options → Progress → Finish.

`painda build` needs a built runtime. In this monorepo run
`npm run build:all` once before the first `painda build`.

## 6. Check before you build

```bash
npx painda check
```

`check` loads and validates `painda.config.ts` and prints the app,
payload and output path. It does not need a real payload.

## Typical scripts

```json
{
  "scripts": {
    "build:dir": "npm run build && electron-builder --dir",
    "build:installer": "npm run build:dir && painda build",
    "release": "npm run build:installer"
  }
}
```

## Next steps

- [configuration.md](configuration.md) — all config fields
- [installer-behavior.md](installer-behavior.md) — silent install, exit
  codes, registry, uninstall
- `examples/demo-app/` — a small real Electron app with a working
  installer config
