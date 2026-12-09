package copy

import "testing"

func TestMatchGlob(t *testing.T) {
	cases := []struct {
		pattern, name string
		want          bool
	}{
		{"*.map", "debug.map", true},
		{"*.map", "resources/debug.map", true},
		{"**/*.map", "resources/debug.map", true},
		{"**/*.map", "a/b/c/debug.map", true},
		{"**/*.map", "debug.map", true},
		{"resources/*", "resources/app.asar", true},
		{"resources/*", "resources/app.asar.unpacked/x.node", false},
		{"resources/**", "resources/app.asar.unpacked/x.node", true},
		{"resources/**/*.node", "resources/app.asar.unpacked/x.node", true},
		{"*.exe", "sub/app.exe", true},
		{"*.exe", "app.asar", false},
		{"a?c.txt", "abc.txt", true},
		{"[ab].txt", "b.txt", true},
		{"[ab].txt", "c.txt", false},
		{"resources\\*.asar", "resources/app.asar", true},
		{"", "a.txt", false},
		{"*", "", false},
		{"[", "a.txt", false},
	}
	for _, c := range cases {
		if got := MatchGlob(c.pattern, c.name); got != c.want {
			t.Errorf("MatchGlob(%q, %q) = %v, want %v", c.pattern, c.name, got, c.want)
		}
	}
}
