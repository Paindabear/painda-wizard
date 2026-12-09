// Package copy implements the recursive directory copy used by the
// installer, mirroring the semantics of
// packages/runtime/electron/installer/extract.ts:
//
//   - two-pass walk (collect file list + sizes, then copy)
//   - per-file progress callback
//   - symlinks and special files are skipped (never followed)
//   - existing files are overwritten; directories are created recursively
//   - best-effort mode preservation
//   - 3-attempt retry with backoff for transient lock/sharing violations
//   - context cancellation checked per file
//   - Windows long-path (\\?\) support
package copy

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// Progress is emitted once per successfully copied file.
type Progress struct {
	Done       int
	Total      int
	BytesDone  int64
	BytesTotal int64
	Current    string // path relative to src root, '/'-separated
}

// File describes one pending copy.
type File struct {
	From string
	To   string
	Rel  string
	Size int64
}

// ErrCancelled is returned when the context is cancelled mid-copy.
var ErrCancelled = fmt.Errorf("cancelled")

// Collect walks src and returns every regular file that should be copied
// into dst. Exclude globs are matched against the '/'-separated relative
// path. Symlinks, sockets, devices and other non-regular files are skipped.
func Collect(src, dst string, exclude []string) ([]File, int64, error) {
	var files []File
	var bytesTotal int64

	root := longPath(src)
	dstRoot := longPath(dst)
	err := filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			return nil
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		// Skip symlinks and anything that isn't a regular file.
		if !info.Mode().IsRegular() {
			return nil
		}
		rel, err := filepath.Rel(root, p)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		for _, g := range exclude {
			if MatchGlob(g, rel) {
				return nil
			}
		}
		// Destination mirrors the source tree under dst.
		to := filepath.Join(dstRoot, filepath.FromSlash(rel))
		files = append(files, File{From: p, To: to, Rel: rel, Size: info.Size()})
		bytesTotal += info.Size()
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	return files, bytesTotal, nil
}

// CopyDir recursively copies src into dst. onProgress is invoked once per
// file (may be nil). ctx cancellation aborts between files and mid-copy.
func CopyDir(ctx context.Context, src, dst string, exclude []string, onProgress func(Progress)) error {
	files, bytesTotal, err := Collect(src, dst, exclude)
	if err != nil {
		return err
	}

	done := 0
	var bytesDone int64
	for _, f := range files {
		if err := ctx.Err(); err != nil {
			return ErrCancelled
		}
		if err := os.MkdirAll(filepath.Dir(f.To), 0o755); err != nil {
			return fmt.Errorf("mkdir %s: %w", filepath.Dir(f.To), err)
		}
		if err := copyFileWithRetry(ctx, f.From, f.To); err != nil {
			return fmt.Errorf("copy %s: %w", f.Rel, err)
		}
		done++
		bytesDone += f.Size
		if onProgress != nil {
			onProgress(Progress{Done: done, Total: len(files), BytesDone: bytesDone, BytesTotal: bytesTotal, Current: f.Rel})
		}
	}
	return nil
}

var retryDelays = []time.Duration{100 * time.Millisecond, 500 * time.Millisecond, 2000 * time.Millisecond}

// copyFileWithRetry copies one file, retrying transient sharing/lock
// violations (AV scanners, indexers) up to 3 attempts.
func copyFileWithRetry(ctx context.Context, from, to string) error {
	var lastErr error
	for attempt := 0; attempt < 3; attempt++ {
		if err := ctx.Err(); err != nil {
			return ErrCancelled
		}
		if err := copyFile(from, to); err == nil {
			return nil
		} else {
			lastErr = err
			if !isRetryable(err) || attempt == 2 {
				return err
			}
		}
		select {
		case <-ctx.Done():
			return ErrCancelled
		case <-time.After(retryDelays[attempt]):
		}
	}
	return lastErr
}

func copyFile(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.OpenFile(to, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o666)
	if err != nil {
		return err
	}
	// Copy via a temp handle; close explicitly to surface write errors.
	_, copyErr := io.Copy(out, in)
	closeErr := out.Close()
	if copyErr != nil {
		return copyErr
	}
	if closeErr != nil {
		return closeErr
	}

	// Preserve mode best-effort.
	if info, err := os.Stat(from); err == nil {
		_ = os.Chmod(to, info.Mode().Perm())
	}
	return nil
}

// isRetryable reports whether err looks like a transient Windows lock /
// sharing violation worth retrying.
func isRetryable(err error) bool {
	if err == nil {
		return false
	}
	s := strings.ToLower(err.Error())
	for _, needle := range []string{
		"being used by another process",
		"access is denied",
		"sharing violation",
		"the process cannot access",
	} {
		if strings.Contains(s, needle) {
			return true
		}
	}
	// Timeout-style errors are also worth one more attempt.
	if pe, ok := err.(interface{ Timeout() bool }); ok && pe.Timeout() {
		return true
	}
	return false
}

// longPath returns p prefixed with \\?\ when it exceeds the classic
// MAX_PATH limit, so Windows APIs can address deep install trees.
// On non-Windows it is a no-op.
func longPath(p string) string {
	if runtime.GOOS != "windows" {
		return p
	}
	if strings.HasPrefix(p, `\\?\`) || strings.HasPrefix(p, `\\.\`) {
		return p
	}
	// UNC paths need \\?\UNC\ instead of \\?\.
	if strings.HasPrefix(p, `\\`) {
		return `\\?\UNC\` + strings.TrimPrefix(p, `\\`)
	}
	if len(p) > 240 { // leave headroom for appended child names
		return `\\?\` + p
	}
	return p
}
