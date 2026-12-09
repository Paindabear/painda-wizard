# Native helper

## Status

There is no `painda-helper` executable yet. `native/` contains one Go
library package, `internal/copy`, and no `cmd/` folder. The Electron
runtime uses the TypeScript copy loop in
`packages/runtime/electron/installer/extract.ts`.

Do not depend on a helper `.exe` in a release, and do not call a helper
subcommand from the runtime. Any note that describes a helper protocol
is a plan, not shipped behavior.

## What exists

`native/internal/copy` is a pure-Go implementation of the same copy
semantics as `extract.ts`:

| Function | Purpose |
|---|---|
| `Collect(src, dst, exclude)` | Walk `src`, skip symlinks and special files, apply exclude globs, return the file list and total bytes. |
| `CopyDir(ctx, src, dst, exclude, onProgress)` | Copy the collected files into `dst`, report one `Progress` per file, retry transient locks, honor context cancellation. |
| `MatchGlob(pattern, name)` | Exclude-pattern matcher. |

Progress fields: `Done`, `Total`, `BytesDone`, `BytesTotal`, `Current`
(relative path, `/`-separated). A cancelled copy returns
`ErrCancelled`.

Retry policy: 3 attempts, waits of 100, 500 and 2000 ms, for Windows
sharing/lock errors. Other errors return immediately.

Long paths: on Windows, `longPath()` adds the `\\?\` prefix above 240
characters and uses `\\?\UNC\` for UNC paths.

There is no registry, shortcut or uninstall code in Go. Those stay in
TypeScript.

## Build and test

```bash
cd native
go build ./...
go vet ./...
gofmt -l .
go test ./...
```

From the repo root:

```bash
node scripts/build-native.mjs
```

Next to `native/go.mod`, the root scripts run `go build ./...`. When
`native/cmd/painda-helper` is added, `build-native.mjs` compiles it to
`native/dist/painda-helper.exe`.

## If you add a helper executable

1. Put the entry point in `native/cmd/painda-helper`.
2. Write the protocol down here before the runtime uses it: every
   subcommand, its arguments, its stdout JSON Lines shape and its exit
   codes.
3. Add the runtime caller in `packages/runtime/electron/native.ts` and
   keep a TypeScript fallback for machines where the binary is absent.
4. Extend CI: `go test ./...` already runs; add a test that runs the
   binary on Windows.
5. Update `native/README.md`.
