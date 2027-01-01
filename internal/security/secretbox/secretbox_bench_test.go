package secretbox

import (
	"testing"
)

func TestSealAllocBound(t *testing.T) {
	b := mustBox(t, fixtureMaster(0), "alloc-check")
	plain := fixturePlain()
	ctx := []byte("table.column/7")
	allocs := testing.AllocsPerRun(200, func() {
		s, err := b.Seal(plain, ctx)
		if err != nil || s == "" {
			t.Fatal(err)
		}
	})
	if allocs > 2 {
		t.Fatalf("Seal allocated %.2f allocs/op, want <= 2", allocs)
	}
}

func BenchmarkSealOpen(b *testing.B) {
	box, err := New(fixtureMaster(0), "bench")
	if err != nil {
		b.Fatal(err)
	}
	plain := fixturePlain()
	ctx := []byte("table.column/7")
	sealed, err := box.Seal(plain, ctx)
	if err != nil {
		b.Fatal(err)
	}
	b.Run("seal", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			if _, err := box.Seal(plain, ctx); err != nil {
				b.Fatal(err)
			}
		}
	})
	b.Run("open", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			if _, err := box.Open(sealed, ctx); err != nil {
				b.Fatal(err)
			}
		}
	})
}
