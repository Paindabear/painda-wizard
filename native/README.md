# Native helper (Go)

## Current state

`native/` contains one Go package today:

```
native/
  go.mod
  internal/copy/
    copy.go       recursive payload copy
    glob.go       exclude-pattern matcher
    *_test.go     unit tests
```

There is **no `painda-helper` executable yet**. The Electron runtime
still uses the TypeScript copy loop in
`packages/runtime/electron/installer/extract.ts`. Do not expect a
helper binary in a release.

Notes that mention `painda-helper` subcommands, a JSON Lines protocol
or `scripts/build-native.mjs` producing an `.exe` describe the planned
state. `scripts/build-native.mjs` compiles the packages now, and will
compile `native/cmd/painda-helper` automatically when that folder
exists.

## `internal/copy`

`copy.CopyDir(ctx, src, dst, exclude, onProgress)` mirrors the
TypeScript extractor:

- two-pass walk: collect regular files and sizes first, then copy;
- one progress callback per copied file, with `Done`, `Total`,
  `BytesDone`, `BytesTotal` and the current relative path;
- symlinks, sockets and devices are skipped, never followed;
- existing files are overwritten; parent folders are created;
- file mode is restored best-effort;
- up to 3 attempts with 100 / 500 / 2000 ms backoff for transient
  Windows lock and sharing errors;
- context cancellation between files and before each retry, returning
  `ErrCancelled`;
- `\\?\` long-path prefix on Windows for paths over 240 characters,
  and `\\?\UNC\` for UNC paths.

`copy.Collect(src, dst, exclude)` returns the file list and total byte
count without copying. `copy.MatchGlob(pattern, name)` implements the
exclude patterns: `*`, `?`, character classes, `**` for any number of
segments, and a pattern without a slash matches a file name at any
depth.

## Build and test

```bash
cd native
go build ./...
go vet ./...
gofmt -l .
go test ./...
```

Or from the repo root:

```bash
node scripts/build-native.mjs
```

The module targets Go 1.27 and is pure Go (`CGO_ENABLED=0` compatible).
Tests use `t.TempDir()` and skip the symlink case when the host cannot
create one.

## Rules for future work

- Keep the copy semantics equal to `extract.ts`. If they must differ,
  change both in the same PR.
- Any new CLI binary belongs in `native/cmd/painda-helper` and must be
  documented in [../docs/native-helper.md](../docs/native-helper.md)
  before the runtime calls it.
- `go vet` and `gofmt -l` must stay clean; CI runs both.
