package copy

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func writeFile(t *testing.T, p, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestCollectMapsDestinationAndSkipsExcluded(t *testing.T) {
	src := t.TempDir()
	dst := t.TempDir()
	writeFile(t, filepath.Join(src, "app.exe"), "exe")
	writeFile(t, filepath.Join(src, "resources", "app.asar"), "asar")
	writeFile(t, filepath.Join(src, "resources", "app.asar.unpacked", "x.node"), "node")
	writeFile(t, filepath.Join(src, "resources", "debug.map"), "map")

	files, total, err := Collect(src, dst, []string{"**/*.map"})
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 3 {
		t.Fatalf("want 3 files, got %d: %+v", len(files), files)
	}
	if total != int64(len("exe")+len("asar")+len("node")) {
		t.Fatalf("unexpected total bytes: %d", total)
	}
	for _, f := range files {
		want := filepath.Join(dst, filepath.FromSlash(f.Rel))
		if f.To != want {
			t.Fatalf("dest mismatch for %s: got %s want %s", f.Rel, f.To, want)
		}
		if f.Size <= 0 {
			t.Fatalf("size not collected for %s", f.Rel)
		}
	}
}

func TestCollectSkipsSymlinks(t *testing.T) {
	if testing.Short() {
		t.Skip("symlink test")
	}
	src := t.TempDir()
	dst := t.TempDir()
	writeFile(t, filepath.Join(src, "real.txt"), "real")
	target := filepath.Join(src, "real.txt")
	link := filepath.Join(src, "link.txt")
	if err := os.Symlink(target, link); err != nil {
		t.Skipf("cannot create symlink: %v", err)
	}

	files, _, err := Collect(src, dst, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 1 || files[0].Rel != "real.txt" {
		t.Fatalf("want only real.txt, got %+v", files)
	}
}

func TestCopyDirCopiesContentAndReportsProgress(t *testing.T) {
	src := t.TempDir()
	dst := t.TempDir()
	writeFile(t, filepath.Join(src, "a.txt"), "hello")
	writeFile(t, filepath.Join(src, "sub", "b.txt"), "world!")

	var seen []Progress
	err := CopyDir(context.Background(), src, dst, nil, func(p Progress) { seen = append(seen, p) })
	if err != nil {
		t.Fatal(err)
	}
	if len(seen) != 2 {
		t.Fatalf("want 2 progress events, got %d", len(seen))
	}
	last := seen[len(seen)-1]
	if last.Done != 2 || last.Total != 2 || last.BytesDone != last.BytesTotal {
		t.Fatalf("bad final progress: %+v", last)
	}
	got, err := os.ReadFile(filepath.Join(dst, "sub", "b.txt"))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != "world!" {
		t.Fatalf("content mismatch: %q", got)
	}
}

func TestCopyDirOverwritesExisting(t *testing.T) {
	src := t.TempDir()
	dst := t.TempDir()
	writeFile(t, filepath.Join(src, "a.txt"), "new")
	writeFile(t, filepath.Join(dst, "a.txt"), "old-and-longer")

	if err := CopyDir(context.Background(), src, dst, nil, nil); err != nil {
		t.Fatal(err)
	}
	got, _ := os.ReadFile(filepath.Join(dst, "a.txt"))
	if string(got) != "new" {
		t.Fatalf("want overwritten content, got %q", got)
	}
}

func TestCopyDirCancelledContext(t *testing.T) {
	src := t.TempDir()
	dst := t.TempDir()
	writeFile(t, filepath.Join(src, "a.txt"), "hello")

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	err := CopyDir(ctx, src, dst, nil, nil)
	if err != ErrCancelled {
		t.Fatalf("want ErrCancelled, got %v", err)
	}
}

func TestCopyDirMissingSource(t *testing.T) {
	err := CopyDir(context.Background(), filepath.Join(t.TempDir(), "nope"), t.TempDir(), nil, nil)
	if err == nil {
		t.Fatal("want error for missing source")
	}
}
