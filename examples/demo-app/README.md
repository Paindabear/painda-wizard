# Demo app

A small but real Electron app. Use it to test painda-wizard from build
to installed app. Unlike `examples/hello`, this app has a real
`win-unpacked` payload, so it produces a working installer.

```
demo-app/
  src/                Electron main, preload and page
  installer-assets/   logo, license, privacy
  painda.config.ts    installer config
```

## Run the app

```bash
npm install
npm start
```

## Build the installer

From the repo root, build the wizard runtime once:

```bash
npm run build:all
```

Then, in this folder:

```bash
npm run dist       # electron-builder --dir → release/win-unpacked
npm run installer  # painda build → dist-installer/
```

Or both:

```bash
npm run release
```

The result is `dist-installer/Painda-Demo-Setup-1.0.0.exe`.

## Check the result

```bash
powershell.exe -NoProfile -ExecutionPolicy Bypass \
  -File ../../scripts/verify-install.ps1 \
  -Path dist-installer/Painda-Demo-Setup-1.0.0.exe
```

Run the installer to see Welcome → License → Privacy → Options →
Progress → Finish. The app installs under
`%LOCALAPPDATA%\Painda Demo` by default.

Test silent mode:

```bash
./dist-installer/Painda-Demo-Setup-1.0.0.exe /S
```

Check `%TEMP%\painda-com.painda.demo-*.log` and
`Settings → Apps → Painda Demo` afterwards.

## Notes

- `payload.from` is `release/win-unpacked` because `build.directories.output`
  is `release`. Change both together.
- `payload.executable` is `Painda Demo.exe`, from `build.productName`.
- The app shows its version from `package.json`. Keep it in sync with
  `app.version` in `painda.config.ts` when you bump the demo.
- `dist/` is ignored for packaging by electron-builder; the demo never
  ships a package-lock of its own.
