package copy

import (
	"path"
	"strings"
)

// MatchGlob reports whether name matches pattern. Both use '/'-separated
// paths. Supported syntax:
//
//   - `*`  matches any run of characters inside one path segment
//   - `?`  matches one character inside one path segment
//   - `[abc]`, `[a-z]` character classes (via path.Match)
//   - `**` matches zero or more whole path segments
//
// A pattern without a slash matches any single segment of name, so
// `*.map` excludes map files at every depth (NSIS-style convenience).
//
// Invalid patterns never match.
func MatchGlob(pattern, name string) bool {
	pattern = strings.TrimPrefix(strings.ReplaceAll(pattern, `\`, "/"), "./")
	name = strings.TrimPrefix(strings.ReplaceAll(name, `\`, "/"), "./")
	if pattern == "" || name == "" {
		return false
	}
	if !strings.Contains(pattern, "/") {
		for _, seg := range strings.Split(name, "/") {
			if ok, err := path.Match(pattern, seg); err == nil && ok {
				return true
			}
		}
		return false
	}
	return matchSegments(strings.Split(pattern, "/"), strings.Split(name, "/"))
}

func matchSegments(pat, segs []string) bool {
	if len(pat) == 0 {
		return len(segs) == 0
	}
	if pat[0] == "**" {
		for i := 0; i <= len(segs); i++ {
			if matchSegments(pat[1:], segs[i:]) {
				return true
			}
		}
		return false
	}
	if len(segs) == 0 {
		return false
	}
	ok, err := path.Match(pat[0], segs[0])
	if err != nil || !ok {
		return false
	}
	return matchSegments(pat[1:], segs[1:])
}
