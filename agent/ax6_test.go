package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestAX6Feed(t *testing.T) {
	path := filepath.Join(t.TempDir(), "wan")
	for _, s := range []string{"", "100 1 0", "101 1 0 0", "92 1 0 0", "100 0 0 0", "100 5 123 456"} {
		if err := os.WriteFile(path, []byte(s), 0600); err != nil {
			t.Fatal(err)
		}
		rd, ok := readAX6(path, time.Unix(100, 0))
		if ok != (s == "100 5 123 456") || ok && (rd.rxB != 123 || rd.txB != 456 || rd.name != "ax6-pppoe-5") {
			t.Errorf("invalid result for %q", s)
		}
	}
}
