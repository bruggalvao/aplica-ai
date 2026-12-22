package auth_test

import (
	"net/http"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func countVerifications(api *testAPI, calculations *atomic.Int32) {
	api.login.WrapVerify(func(verify func(string, string) (bool, error)) func(string, string) (bool, error) {
		return func(stored, password string) (bool, error) {
			calculations.Add(1)
			return verify(stored, password)
		}
	})
}

// atOnce sends one wrong password from each browser, all at the same moment, and counts the answers by status.
// A busy answer says nothing about the block, so that request is sent again, as its Retry-After asks.
func atOnce(t *testing.T, email string, browsers []*browser) map[int]int {
	t.Helper()
	start := make(chan struct{})
	statuses := make(chan int, len(browsers))
	var sending sync.WaitGroup
	for _, b := range browsers {
		sending.Go(func() {
			<-start
			response := b.enter(email, wrongSecret)
			for response.Header.Get("Retry-After") == "1" {
				time.Sleep(20 * time.Millisecond)
				response = b.enter(email, wrongSecret)
			}
			statuses <- response.StatusCode
		})
	}
	close(start)
	sending.Wait()
	close(statuses)
	counted := map[int]int{}
	for status := range statuses {
		counted[status]++
	}
	return counted
}

// A burst must not get more tries than one request after the other would.
func TestManyRequestsAtOnceGetAtMostTenPasswordChecks(t *testing.T) {
	const requests = 300
	api := withAccount(t)
	var calculations atomic.Int32
	countVerifications(api, &calculations)
	// A shared limit of connections: Windows refuses hundreds of new ones in the same instant.
	connections := &http.Transport{MaxConnsPerHost: 100, MaxIdleConnsPerHost: 100}
	t.Cleanup(connections.CloseIdleConnections)
	browsers := make([]*browser, requests)
	for i := range browsers {
		browsers[i] = api.browser(t)
		browsers[i].client.Transport = connections
	}

	got := atOnce(t, "ana@x.com", browsers)

	if got[http.StatusUnauthorized] != 10 || got[http.StatusTooManyRequests] != requests-10 {
		t.Errorf("answers %v, want ten 401 and the rest 429", got)
	}
	if checked, saved := calculations.Load(), api.count(t, "login_failure"); checked != 10 || saved != 10 {
		t.Errorf("%d passwords checked and %d rows, want 10", checked, saved)
	}
}

// With one try left and two instances of the API, only one of the requests may check a password. Without the
// lock on the email, several count nine at the same time. Twenty rounds, so that this always shows.
func TestOneTryLeftIsOneEvenAcrossInstances(t *testing.T) {
	api := withAccount(t)
	other := api.secondInstance(t)
	var calculations atomic.Int32
	countVerifications(api, &calculations)
	countVerifications(other, &calculations)

	for round := range 20 {
		email := "pessoa" + strconv.Itoa(round) + "@x.com"
		api.failedAt(t, email, 9, time.Minute)
		var browsers []*browser
		for _, instance := range []*testAPI{api, other} {
			for range hashingCeiling {
				browsers = append(browsers, instance.browser(t))
			}
		}
		calculations.Store(0)

		got := atOnce(t, email, browsers)

		if checked := calculations.Load(); checked != 1 || got[http.StatusUnauthorized] != 1 || got[http.StatusTooManyRequests] != 7 {
			t.Fatalf("round %d: %d passwords checked and answers %v, want 1 check, one 401 and seven 429", round+1, checked, got)
		}
	}
}

// Creating an account and logging in compute the same thing, so they share the same four places.
func TestLoginAndCreatingAccountsShareTheCalculationPlaces(t *testing.T) {
	api := withAccount(t)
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

	response := api.browser(t).enter("ana@x.com", goodSecret)
	if response.Header.Get("Retry-After") != "1" {
		t.Errorf("Retry-After = %q, want 1", response.Header.Get("Retry-After"))
	}
	wantBusy(t, response)
	if got := api.count(t, "login_failure"); got != 0 {
		t.Errorf("a busy answer counted %d wrong passwords", got)
	}

	held.release()
	for range hashingCeiling {
		receive(t, answers)
	}
}

// The other way round: four logins in progress leave no place to create an account.
func TestLoginsInProgressKeepTheirPlaces(t *testing.T) {
	api := withAccount(t)
	release := make(chan struct{})
	started := make(chan struct{}, hashingCeiling)
	api.login.WrapVerify(func(verify func(string, string) (bool, error)) func(string, string) (bool, error) {
		return func(stored, password string) (bool, error) {
			started <- struct{}{}
			<-release
			return verify(stored, password)
		}
	})
	var sending sync.WaitGroup
	free := sync.OnceFunc(func() { close(release) })
	t.Cleanup(func() {
		free()
		sending.Wait()
	})
	for range hashingCeiling {
		b := api.browser(t)
		sending.Go(func() { b.enter("ninguem@x.com", wrongSecret) })
	}
	for range hashingCeiling {
		receive(t, started)
	}

	api.invite(t, "bia@x.com", "invite-of-bia", time.Hour)
	wantBusy(t, api.browser(t).create("invite-of-bia", goodSecret))

	// Here and not only in the cleanup, which starts after the context of these requests ends.
	free()
	sending.Wait()
}
