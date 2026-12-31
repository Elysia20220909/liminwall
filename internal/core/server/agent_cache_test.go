package server

import (
	"cmp"
	"database/sql/driver"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"regexp"
	"strings"
	"testing"

	"github.com/Elysia20220909/liminwall/internal/ai/llmpool"
)

// agentRowWrite matches the writes that change an agent. Deleting an LLM profile is one of them: the
// foreign key clears agents.llm_profile_id.
var agentRowWrite = regexp.MustCompile(`^\s*(?:INSERT INTO|UPDATE|DELETE FROM) (?:agents|agent_prompts|agent_visibility|agent_skill_visibility|llm_profiles)\b`)

// agentRowStub is a database with a single agent. Every write to the agent gives its row a new
// revision, shown as the description, so an outdated copy can be told from the current row.
type agentRowStub struct {
	exists      bool
	revision    int
	refuse      string // a write that contains this text fails
	beforeWrite func()
}

func (a *agentRowStub) respond(_, query string, args []any) ([]string, [][]driver.Value, error) {
	if agentRowWrite.MatchString(query) {
		a.beforeWrite()
		if a.refuse != "" && strings.Contains(query, a.refuse) {
			return nil, nil, errors.New("write refused")
		}
		a.revision++
		switch {
		case strings.Contains(query, "INSERT INTO agents("):
			a.exists = true
		case strings.Contains(query, "DELETE FROM agents"):
			a.exists = false
		}
	}
	switch {
	case strings.HasPrefix(query, "SELECT id,key,name"), strings.Contains(query, "INSERT INTO agents("):
		if !a.exists {
			return nil, nil, nil
		}
		return make([]string, 19), [][]driver.Value{{
			int64(1), args[0], "Agent", fmt.Sprintf("revision %d", a.revision), "assistant", false, true,
			int64(5), int64(600), false, false, "", int64(0), "", int64(0), "serial", "all", int64(5), nil,
		}}, nil
	case strings.HasPrefix(query, "SELECT id FROM agents"), strings.HasPrefix(query, "SELECT current_prompt_id"),
		strings.Contains(query, "agent_prompts"):
		return []string{"n"}, [][]driver.Value{{int64(1)}}, nil
	case strings.HasPrefix(query, "SELECT is_default"):
		return []string{"is_default"}, [][]driver.Value{{false}}, nil
	}
	return nil, nil, nil
}

// Another run may read the agent right before any write and put the old row into the cache. Once
// the route has answered, even with an error after its first write, the next run has to see the row
// as it is in the database.
func TestAgentWriteRoutesDropCachedAgent(t *testing.T) {
	for _, tc := range []struct {
		name   string
		route  func(*Server, http.ResponseWriter, *http.Request)
		body   string
		key    string // default: worker
		absent bool   // the agent does not exist yet
		refuse string
		code   int // default: 200
	}{
		{name: "create", route: (*Server).pgCreateAgent, body: `{"key":"worker","name":"Worker"}`, absent: true},
		{name: "update", route: (*Server).pgUpdateAgent, body: `{"name":"Worker"}`},
		{name: "delete", route: (*Server).pgDeleteAgent},
		{name: "config max_turns", route: (*Server).pgSaveAgentConfig, body: `{"max_turns":42}`},
		{name: "config run_seconds", route: (*Server).pgSaveAgentConfig, body: `{"run_seconds":60}`},
		{name: "config web_search", route: (*Server).pgSaveAgentConfig, body: `{"web_search":true}`},
		{name: "config interactive_shell", route: (*Server).pgSaveAgentConfig, body: `{"interactive_shell":true}`},
		{name: "config llm_profile_id", route: (*Server).pgSaveAgentConfig, body: `{"llm_profile_id":null}`},
		{name: "config trigger", route: (*Server).pgSaveAgentConfig, body: `{"trigger_run_mode":"parallel"}`},
		{name: "config fails after llm_profile_id", route: (*Server).pgSaveAgentConfig, body: `{"llm_profile_id":null,"max_turns":42}`, refuse: "SET max_turns", code: 500},
		{name: "config fails after max_turns", route: (*Server).pgSaveAgentConfig, body: `{"max_turns":42,"run_seconds":60}`, refuse: "SET run_seconds", code: 500},
		{name: "prompt", route: (*Server).pgSavePrompt, body: `{"template":"Hello"}`},
		{name: "prompt reset", route: (*Server).pgResetPrompt},
		{name: "wrap-up", route: (*Server).pgSaveWrapup, body: `{"prompt":"Stop","max_turns":3}`},
		{name: "wrap-up fails half-way", route: (*Server).pgSaveWrapup, body: `{"prompt":"Stop","max_turns":3}`, refuse: "SET wrapup_max_turns", code: 500},
		{name: "wrap-up reset", route: (*Server).pgResetWrapup},
		{name: "wrap-up reset fails half-way", route: (*Server).pgResetWrapup, refuse: "SET wrapup_max_turns", code: 500},
		{name: "task timeout wrap-up", route: (*Server).pgSaveTaskTimeoutWrapup, body: `{"prompt":"Stop","max_turns":3}`},
		{name: "task timeout wrap-up reset", route: (*Server).pgResetTaskTimeoutWrapup},
		{name: "visibility", route: (*Server).pgSetAgentVisibility, body: `{"mcp":[1],"skill":["recon"]}`},
		{name: "LLM profile delete", route: (*Server).pgDeleteProfile},
		{name: "reporter seed", key: "reporter", absent: true, route: func(s *Server, _ http.ResponseWriter, _ *http.Request) { s.seedReporterAgent() }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			key := cmp.Or(tc.key, "worker")
			stub := &agentRowStub{exists: !tc.absent, refuse: tc.refuse}
			pg, _ := openSrvPerfDB(t, stub.respond)
			s := &Server{m: &Manager{pg: pg}, llmHealth: llmpool.NewRegistry(nil, nil)}
			stub.beforeWrite = func() { _, _ = s.m.GetAgentByKey(key) }

			req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(tc.body))
			req.SetPathValue("key", key)
			req.SetPathValue("id", "1")
			rec := httptest.NewRecorder()
			tc.route(s, rec, req)
			if want := cmp.Or(tc.code, http.StatusOK); rec.Code != want {
				t.Fatalf("setup: the route answered %d, want %d: %s", rec.Code, want, rec.Body)
			}
			if stub.revision == 0 {
				t.Fatal("setup: the route did not write to the agent")
			}

			want, err := pg.GetAgentByKey(key)
			if err != nil {
				t.Fatal(err)
			}
			got, err := s.m.GetAgentByKey(key)
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(got, want) {
				t.Fatalf("the next run would use an outdated agent\n got %+v\nwant %+v", got, want)
			}
		})
	}
}
