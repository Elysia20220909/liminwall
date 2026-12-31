package agent

import (
	"encoding/json"
	"testing"

	"github.com/Elysia20220909/liminwall/internal/core/db"
)

// foldedChainsWithRevival returns two settled chains, 1→2 and 11→12, that are both
// folded into digests, plus a new open intent derived from fact 2. That intent makes
// the first chain hot again and leaves the second one cold.
func foldedChainsWithRevival() (coldGraphSource, map[int64]int64) {
	st := makeColdTestStore(2)
	st.nodes = append(st.nodes, &db.Node{ID: 99, Kind: db.KindIntent, State: "open", Payload: json.RawMessage(`{"summary":"follow-up"}`)})
	st.edges = append(st.edges, db.Edge{From: 2, Rel: db.RelDerivedFrom, To: 99})
	return st, map[int64]int64{1: 900, 2: 900, 11: 901, 12: 901}
}

func TestHiddenMembersShowsRevivedMembers(t *testing.T) {
	hidden := hiddenMembers(foldedChainsWithRevival())
	for _, id := range []int64{1, 2} {
		if hidden(id) {
			t.Errorf("§6 violation: node %d is hot again but still folded away", id)
		}
	}
}

func TestHiddenMembersKeepsColdMembersFolded(t *testing.T) {
	hidden := hiddenMembers(foldedChainsWithRevival())
	for _, id := range []int64{11, 12} {
		if !hidden(id) {
			t.Errorf("node %d is covered and still cold but shown again", id)
		}
	}
}
