# CLI reference

The binary is `painda`, installed by `@painda/wizard`.

```bash
npx painda <command> [options]
```

## `painda init`

Creates `painda.config.ts`, creates `installer-assets/`, and adds
`"build:installer": "painda build"` to `package.json`.

| Flag | Description |
|---|---|
| `-f`, `--force` | Overwrite an existing `painda.config.ts`. |
| `--no-scripts` | Do not change `package.json`. |

The command fails with exit code 1 when the config exists and `--force`
is not set.

## `painda build`

Builds the installer from the config.

| Flag | Default | Description |
|---|---|---|
| `-c`, `--config <path>` | current directory | Config file, or a folder that contains one. |
| `-v`, `--verbose` | `false` | Print electron-builder details, artifact paths and stack traces. |

Config lookup order in a folder:

1. `painda.config.ts`
2. `painda.config.mts`
3. `painda.config.js`
4. `painda.config.mjs`
5. `painda.config.json`

TypeScript configs are transpiled on the fly with `jiti`. No `ts-node`
step is needed.

The pipeline:

1. Validate the config and the payload paths.
2. Find the runtime: `bundled-runtime/` in the package, or
   `packages/runtime` in this monorepo.
3. Stage the payload, logo, background, license, privacy, hooks and
   `painda.runtime-config.json` in a temporary folder.
4. Run electron-builder with target `portable` and the configured
   architecture, app id, product name and icon.
5. Copy the resulting `.exe` to `output.dir`, with a fallback for a
   file locked by Explorer.
6. Delete the temporary folder.

`painda build` only runs on Windows. It exits with code 1 on failure.

## `painda check`

Loads and validates the config without building anything.

```bash
npx painda check
npx painda check -c examples/hello
```

Prints the app name and version, `payload.from` and the output path.
Exit code 1 if the config is missing or invalid.

## Not implemented

`painda doctor` appears in older notes but does not exist in the CLI.
Do not rely on it. Until it lands, `painda check` plus the build log
are the supported diagnostics.

## Exit codes

The CLI itself uses 0 for success and 1 for a config or build error.
The produced installer uses MSI-style codes; see
[installer-behavior.md](installer-behavior.md).

## Environment

| Variable | Used by |
|---|---|
| `PAINDA_DEV=1` | Runtime dev mode (Vite dev server, example config). |
| `PAINDA_CERT_PASSWORD` (or the name in `signing.certificatePasswordEnv`) | Code signing password. |
| `CSC_LINK`, `CSC_KEY_PASSWORD` | Set by the CLI for electron-builder. |
| `PAINDA_SKIP_EXE_EDIT=1` | Skip the electron-builder step that sets the exe icon and version strings. |

### `PAINDA_SKIP_EXE_EDIT`

Use this variable when the build stops with `Cannot create symbolic link`.
The step that edits the exe downloads the `winCodeSign` bundle first.
That bundle holds macOS symlinks. Windows cannot create them without
the symlink permission, so the step fails.

With the variable set, the build skips the step and writes the
installer without the custom exe icon and version strings. A
signed build must not use it.
