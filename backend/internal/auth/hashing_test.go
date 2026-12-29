package auth_test

import (
	"net/http"
	"strconv"
	"sync"
	"testing"
	"time"
)

// Argon2id holds 19 MiB while it runs: four at a time is what the process accepts.
const hashingCeiling = 4

// heldHashing keeps every password hash in progress until release, and remembers how many ran at once.
type heldHashing struct {
	mu            sync.Mutex
	running, peak int
	started       chan struct{}
	release       func()
	requests      sync.WaitGroup
}

func holdHashing(t *testing.T, api *testAPI) *heldHashing {
	t.Helper()
	gate := make(chan struct{})
	held := &heldHashing{started: make(chan struct{}, 100), release: sync.OnceFunc(func() { close(gate) })}
	api.login.WrapHash(func(hash func(string) string) func(string) string {
		return func(password string) string {
			held.mu.Lock()
			held.running++
			held.peak = max(held.peak, held.running)
			held.mu.Unlock()
			defer func() {
				held.mu.Lock()
				held.running--
				held.mu.Unlock()
			}()
			held.started <- struct{}{}
			<-gate
			return hash(password)
		}
	})
	// A failed test must not leave requests stuck, or the server never closes.
	t.Cleanup(func() {
		held.release()
		held.requests.Wait()
	})
	return held
}

// create sends the request without waiting for it.
func (h *heldHashing) create(t *testing.T, api *testAPI, invite string, answers chan<- *http.Response) {
	t.Helper()
	b := api.browser(t)
	h.requests.Go(func() { answers <- b.create(invite, goodSecret) })
}

func receive[T any](t *testing.T, from <-chan T) T {
	t.Helper()
	select {
	case value := <-from:
		return value
	case <-time.After(10 * time.Second):
		t.Fatal("nothing came in 10 seconds")
		panic("unreachable")
	}
}

func wantBusy(t *testing.T, response *http.Response) {
	t.Helper()
	wait, err := strconv.Atoi(response.Header.Get("Retry-After"))
	if err != nil || wait < 1 {
		t.Errorf("Retry-After = %q", response.Header.Get("Retry-After"))
	}
	if len(response.Cookies()) != 0 {
		t.Error("a refused request set a cookie")
	}
	wantProblem(t, response, http.StatusTooManyRequests, "muitas_tentativas")
}

// One valid link must not buy one hash per request, or a burst takes the memory of the process.
func TestSimultaneousRequestsWithOneInviteStayUnderTheHashingCeiling(t *testing.T) {
	const requests = 40
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	held := holdHashing(t, api)

	answers := make(chan *http.Response, requests)
	for range requests {
		held.create(t, api, inviteToken, answers)
	}
	// Every request above the ceiling is answered while the four are still hashing.
	for range requests - hashingCeiling {
		wantBusy(t, receive(t, answers))
	}
	api.wantCounts(t, 0, 0, 1)

	held.release()
	statuses := map[int]int{}
	for range hashingCeiling {
		statuses[receive(t, answers).StatusCode]++
	}
	if statuses[http.StatusCreated] != 1 || statuses[http.StatusGone] != hashingCeiling-1 {
		t.Errorf("got %v, want one 201 and the others 410", statuses)
	}
	api.wantCounts(t, 1, 1, 0)

	held.mu.Lock()
	defer held.mu.Unlock()
	if held.peak != hashingCeiling {
		t.Errorf("%d hashes ran at once, want %d", held.peak, hashingCeiling)
	}
}

// Whoever insists from one address leaves two places, where the others still get in.
func TestOneAddressTakesAtMostHalfOfTheHashingCeiling(t *testing.T) {
	const requests = 10
	api := withAccount(t)
	api.invite(t, "bia@x.com", inviteToken, time.Hour)
	held := holdHashing(t, api)
	attacker := api.browser(t)
	answers := make(chan *http.Response, requests)
	for range requests {
		held.requests.Go(func() { answers <- attacker.create(inviteToken, goodSecret) })
	}
	for range requests - hashingCeiling/2 {
		wantBusy(t, receive(t, answers))
	}

	// The same places for everything that computes a password.
	wantBusy(t, attacker.enter("ana@x.com", goodSecret))
	if response := api.browser(t).enter("ana@x.com", goodSecret); response.StatusCode != http.StatusOK {
		t.Errorf("another address answered %d", response.StatusCode)
	}

	held.release()
	for range hashingCeiling / 2 {
		receive(t, answers)
	}
	held.mu.Lock()
	defer held.mu.Unlock()
	if held.peak != hashingCeiling/2 {
		t.Errorf("%d hashes ran at once, want %d", held.peak, hashingCeiling/2)
	}
}

// The refusal comes before anything is spent, so the same link works a moment later.
func TestBusyAnswerKeepsTheInviteValid(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	held := holdHashing(t, api)
	answers := make(chan *http.Response, hashingCeiling)
	for i := range hashingCeiling {
		token := "invite-" + strconv.Itoa(i)
		api.invite(t, token+"@x.com", token, time.Hour)
		held.create(t, api, token, answers)
	}
	for range hashingCeiling {
		receive(t, held.started)
	}

	b := api.browser(t)
	refused := make(chan *http.Response, 1)
	held.requests.Go(func() { refused <- b.create(inviteToken, goodSecret) })
	wantBusy(t, receive(t, refused))
	api.wantCounts(t, 0, 0, hashingCeiling+1)
	// Looking at the invite costs no hashing, so it keeps answering.
	if response := b.check(inviteToken); response.StatusCode != http.StatusOK {
		t.Errorf("checking answered %d while the hashing was busy", response.StatusCode)
	}

	held.release()
	for range hashingCeiling {
		if response := receive(t, answers); response.StatusCode != http.StatusCreated {
			t.Errorf("a held request answered %d", response.StatusCode)
		}
	}
	// The slots are free again.
	b.mustCreate(inviteToken, goodSecret)
}
