# Installer behavior

This page describes what the produced installer `.exe` does at run time.
The logic lives in `packages/runtime/electron/`.

## Launch modes

| Mode | How it starts | UI |
|---|---|---|
| Install | Normal launch | Welcome → License → Privacy → Options → Progress → Finish |
| Maintenance | Normal launch, app already installed | Maintenance page: Reinstall / Repair / Uninstall |
| Update | `--painda-update [--install-path=DIR] [--painda-allow-downgrade]` | Update animation, no pages |
| Silent | `/S`, `/s`, `-s` or `--silent` | No window; JSON Lines on stdout |

Maintenance mode is detected from the uninstall registry entry
(`DisplayVersion`). Update mode also checks the version and refuses a
downgrade unless `--painda-allow-downgrade` is present.

In update mode, if `--install-path` is missing, the runtime reads
`InstallLocation` from the registry (HKCU first, then HKLM).

## What the install does

1. Create the install folder. If it did not exist before, it is
   removed again on rollback.
2. Run the `preInstall` hook, if configured.
3. Copy `resources/payload/` into the install folder, with progress
   and retries for locked files (EBUSY, EPERM, EACCES, ETXTBSY).
4. Create the desktop and/or Start-menu shortcuts.
5. Write the Add/Remove Programs entry.
6. Add the Run key when `launchOnStartup` is true.
7. Write `uninstall.ps1` and its `.sha256` sidecar.
8. Verify that the app `.exe` exists in the install folder.
9. Run the `postInstall` hook, if configured.

Any failure before step 9 runs the rollback stack in reverse order:
remove the Run key, remove the registry entry, remove shortcuts, remove
the install folder if it was created by this run.

Cancelling during Progress aborts at the next phase boundary or the
next copied file, then runs the same rollback. The final progress event
has `phase: "cancelled"`.

## Shortcuts

- Desktop: `%USERPROFILE%\Desktop\<app.name>.lnk`
- Start menu: `%APPDATA%\Microsoft\Windows\Start Menu\Programs\<publisher>\<app.name>.lnk`

The publisher folder is used only when `publisher` is set and is not
`Unknown Publisher`. Shortcuts point at the main `.exe` and use
`tagline` (or the app name) as the description.

## Registry

Per-user (default):

```
HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\<app.id>
```

Per-machine (`installMode: 'per-machine'`):

```
HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\<app.id>
```

Values written with `reg.exe`:

| Value | Type |
|---|---|
| `DisplayName` | REG_SZ |
| `DisplayVersion` | REG_SZ |
| `Publisher` | REG_SZ |
| `InstallLocation` | REG_SZ |
| `UninstallString` | REG_SZ |
| `QuietUninstallString` | REG_SZ |
| `DisplayIcon` | REG_SZ |
| `HelpLink` (when `publisherUrl` is set) | REG_SZ |
| `EstimatedSize` | REG_DWORD, in KB |
| `NoModify`, `NoRepair` | REG_DWORD `1` |

With `launchOnStartup`, the exe path is written as a quoted value named
`<app.id>` under:

```
<HKCU|HKLM>\Software\Microsoft\Windows\CurrentVersion\Run
```

## Uninstaller

The install writes `<install dir>\uninstall.ps1` and
`uninstall.ps1.sha256`. The script:

- asks for confirmation unless `-Silent` is passed;
- removes the desktop and Start-menu shortcuts;
- removes the Run value when it was created;
- removes the uninstall registry key;
- deletes the install folder after a 2 second delay, so the script is
  not locked by its own process.

The wizard's own uninstall action checks the SHA-256 of the script
against the sidecar before it runs. If the sidecar is missing or the
hash does not match, it refuses to run the script and falls back to a
plain folder delete.

The Add/Remove Programs entry stays until the script removes it. Both
`UninstallString` and `QuietUninstallString` run the same script;
`-Silent` only removes the confirmation dialog.

## Silent / unattended install

```cmd
MyApp-Setup.exe /S
MyApp-Setup.exe /S /D=C:\Apps\MyApp
MyApp-Setup.exe --silent --install-path=C:\Apps\MyApp
```

- No window is created.
- License and privacy pages are skipped. Passing `/S` means you accept
  them.
- If the app is running, it is closed gracefully (5 s) and then
  force-killed. Failure to close it aborts the install.
- Progress goes to stdout as one JSON object per line:

```json
{"phase":"extract","percent":42,"message":"Kopiere Dateien… 12/30 (4.1 / 9.8 MB)"}
{"phase":"done","percent":100}
```

`percent` values are global, 0–100. Phases: `extract`, `shortcuts`,
`registry`, `finalize`, `done`, `error`, `cancelled`.

- Errors go to stderr.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Success |
| 1602 | User cancelled |
| 1603 | Fatal install error |
| 1618 | Another install is already running |
| 3010 | Reboot required (reserved; not emitted yet) |

The wizard calls `app.exit(code)`. A second instance is blocked by a
single-instance lock and exits with 1618.

## Running-app check

Before install and update, the runtime looks for `payload.executable`
in the process list (`tasklist`). The UI can ask the user to close the
app; silent mode closes it without asking. Update mode always closes it.

## Logging

The runtime writes a JSON Lines install log to
  `%TEMP%\painda-<app.id>-<timestamp>.log`, one object per line. On
  success it copies the log into the install folder as `install.log`
  (best-effort). The log path can be read through the
  `painda:get-log-path` IPC handler.

## Update mode with electron-updater

```ts
autoUpdater.on('update-downloaded', (info) => {
  spawn(info.downloadedFile, [
    '--painda-update',
    '--install-path', app.getPath('exe').replace(/\\[^\\]+$/, ''),
  ], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
});
```

The wizard handles first install and the update payload. Normal
`electron-updater` checks keep working; the wizard is not in the update
check path.

## Maintenance mode

When the app is installed, the wizard shows:

- **Reinstall** — copies the payload again over the existing install.
- **Repair** — same as reinstall.
- **Uninstall** — runs the verified `uninstall.ps1`.

Registry detection reads `DisplayVersion` from HKCU, then HKLM.
