# Configuration reference

`painda.config.ts` exports a config made with `defineConfig()`.
`defineConfig` is an identity helper: it gives types and autocomplete.
The CLI validates the value with the zod schema in
`packages/wizard/src/config.ts` when it loads the file.

Relative paths are resolved from the folder that contains the config
file, not from the current working directory.

## `app` (required)

| Field | Type | Default | Description |
|---|---|---|---|
| `id` | `string` | — | Reverse-DNS id, letters, digits, dots and dashes. Used for registry keys and the install path. |
| `name` | `string` | — | Display name in the wizard, shortcuts and Settings → Apps. |
| `version` | `string` | — | Version string shown in the wizard and written to the registry. |
| `publisher` | `string` | `Unknown Publisher` | Publisher in Add/Remove Programs and in the Start-menu folder. |
| `publisherUrl` | `string` (URL) | — | Link on the Finish page and the `HelpLink` registry value. |
| `tagline` | `string` | — | One line under the app name on the Welcome page. Also used as the shortcut description. |

`id` must match `/^[a-z0-9.-]+$/i`.

## `branding`

| Field | Type | Default | Description |
|---|---|---|---|
| `primaryColor` | `#rgb` or `#rrggbb` | `#4f46e5` | Buttons, progress bar and accents. |
| `accentColor` | hex color | — | Secondary accent. |
| `logo` | `string` | — | Square PNG, 256×256 or larger. Shown in the wizard header and served as `brand://logo`. |
| `backgroundImage` | `string` | — | Background image, served as `brand://background`. |
| `icon` | `string` | — | Icon for the installer `.exe`. electron-builder accepts a `.png` or `.ico`. |
| `fontFamily` | `string` | system stack | CSS `font-family` value. |
| `theme` | `'light' \| 'dark' \| 'auto'` | `'auto'` | Wizard color mode. `auto` follows the Windows setting. |

If a path is set but the file does not exist, `painda build` stops
with an error.

## `pages`

All pages are optional, but `pages.options`, `pages.welcome` and
`pages.finish` always exist after validation because each has a default.

### `pages.welcome`

```ts
welcome: {
  enabled: true,            // default true
  title?: string,
  subtitle?: string,
  body?: string,
}
```

### `pages.license`

```ts
license: {
  enabled: true,            // default true
  file: './installer-assets/license.txt',
  mustScroll: false,        // default false
}
```

`file` is required when the page is present. `.txt` and `.md` are
copied into the runtime's `assets` folder. With `mustScroll: true` the
accept button stays disabled until the user reaches the bottom.

### `pages.privacy`

```ts
privacy: {
  enabled: true,
  file: './installer-assets/privacy.txt',
}
```

### `pages.options`

| Field | Type | Default | Description |
|---|---|---|---|
| `enabled` | `boolean` | `true` | Show the options page. |
| `allowChangeInstallPath` | `boolean` | `true` | Allow the folder picker. |
| `defaultPath` | `string` | `${LOCALAPPDATA}/Programs/${appId}` | Install folder template. Tokens below. |
| `installMode` | `'per-user' \| 'per-machine'` | `'per-user'` | Registry hive and UAC level. |
| `desktopShortcut` | `boolean` | `true` | Pre-checked desktop shortcut. |
| `startMenuShortcut` | `boolean` | `true` | Pre-checked Start-menu shortcut. |
| `launchOnStartup` | `boolean` | `false` | Add the app to the Run key. |

`installMode` changes two things:

- `per-user` writes HKCU, installs under `%LOCALAPPDATA%`, no admin.
- `per-machine` writes HKLM and builds the installer with
  `requestedExecutionLevel=requireAdministrator`, so Windows shows a
  UAC prompt on launch.

### `pages.finish`

```ts
finish: {
  runApp: true,             // default true
  links?: [{ label: string, url: string }],
}
```

`links` must be absolute URLs. They open in the default browser.

## `payload` (required)

| Field | Type | Description |
|---|---|---|
| `from` | `string` | Folder with the unpacked app, normally `win-unpacked`. |
| `executable` | `string` | `.exe` name inside `from`. Used for shortcuts, verification and the running-app check. |
| `exclude` | `string[]` | Optional glob patterns. They are stored in the config; the current runtime copy step does not read them yet. |

`painda build` checks that `from` exists and that `from/executable`
exists before it starts.

## `output`

| Field | Type | Default | Description |
|---|---|---|---|
| `dir` | `string` | `dist-installer` | Folder for the produced installer. |
| `filename` | `string` | `${name}-Setup-${version}.exe` | Name template. Tokens: `${name}` (spaces become dashes), `${version}`, `${arch}`. |
| `arch` | `'x64' \| 'arm64'` | `x64` | Target architecture. |

## `signing`

```ts
signing: {
  certificateFile: './certs/my-cert.pfx',
  certificatePasswordEnv: 'PAINDA_CERT_PASSWORD',
  timestampUrl: 'http://timestamp.digicert.com',
}
```

| Field | Type | Default |
|---|---|---|
| `certificateFile` | `string` | — |
| `certificatePasswordEnv` | `string` | `PAINDA_CERT_PASSWORD` |
| `timestampUrl` | URL | `http://timestamp.digicert.com` |

The CLI sets `CSC_LINK` and `CSC_KEY_PASSWORD` for electron-builder and
sets both RFC 3161 and legacy timestamp servers. Set the password in
the named environment variable; never put it in the config.

If `certificateFile` is set but the file is missing, the build prints a
warning and continues without signing. If the password variable is
empty, the build prints a warning too.

## `hooks`

```ts
hooks: {
  preInstall: './hooks/preInstall.ps1',
  postInstall: './hooks/postInstall.ps1',
}
```

Both must be `.ps1` files. The CLI copies them into
`resources/hooks/` as `preInstall.ps1` and `postInstall.ps1` and
rewrites the stored config to those names.

Environment passed to a hook:

| Variable | Value |
|---|---|
| `PAINDA_INSTALL_PATH` | Resolved install folder |
| `PAINDA_APP_ID` | `app.id` |
| `PAINDA_APP_VERSION` | `app.version` |
| `PAINDA_APP_NAME` | `app.name` |
| `PAINDA_PHASE` | `preInstall` or `postInstall` |

The working directory is the install folder. Hooks run with
`-NoProfile -NonInteractive -ExecutionPolicy Bypass`.

A failing `preInstall` aborts the install and rolls it back. A failing
`postInstall` does not fail the install; the Finish page shows a
warning.

## Path tokens

`pages.options.defaultPath` supports these tokens:

| Token | Value on the user's machine |
|---|---|
| `${LOCALAPPDATA}` | `C:\Users\<user>\AppData\Local` |
| `${PROGRAMFILES}` | `C:\Program Files` |
| `${appId}` | `app.id` |
| `${appName}` | `app.name` |

Example:

```ts
defaultPath: '${LOCALAPPDATA}\\Programs\\My App'
```
