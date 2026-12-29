package auth_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// wrongLogins sends wrong passwords, each for an email of its own, so that no email reaches its limit.
func (b *browser) wrongLogins(name string, times int, headers ...string) {
	b.t.Helper()
	for i := range times {
		if response := b.enter(name+strconv.Itoa(i)+"@x.com", wrongSecret, headers...); response.StatusCode != http.StatusUnauthorized {
			b.t.Fatalf("wrong password %d answered %d", i+1, response.StatusCode)
		}
	}
}

func (a *testAPI) wantOriginAttempts(t *testing.T, want int) {
	t.Helper()
	if got := a.count(t, "origin_attempt"); got != want {
		t.Errorf("%d attempts counted against the origins, want %d", got, want)
	}
}

// insist keeps eight connections of one address trying passwords, each for another email, until stop. The caller
// defers stop, because a cleanup only starts after the context of the requests ends.
func (a *testAPI) insist(t *testing.T) (stop func()) {
	t.Helper()
	stopping := make(chan struct{})
	var sending sync.WaitGroup
	attacker := a.browser(t)
	busy := make(chan struct{}, 1)
	for connection := range 8 {
		sending.Go(func() {
			for i := 0; ; i++ {
				select {
				case <-stopping:
					return
				default:
				}
				attacker.enter("alvo"+strconv.Itoa(connection)+"."+strconv.Itoa(i)+"@x.com", wrongSecret)
				select {
				case busy <- struct{}{}:
				default:
				}
			}
		})
	}
	receive(t, busy)
	return func() {
		close(stopping)
		sending.Wait()
	}
}

// The reason of APAI-18: whoever insists from one network must not keep people in the others out.
func TestOneAddressInsistingKeepsNobodyElseOut(t *testing.T) {
	const tries = 40
	for name, person := range map[string]struct {
		want int
		try  func(t *testing.T, api *testAPI, b *browser, i int) *http.Response
	}{
		"logging in": {http.StatusOK, func(_ *testing.T, _ *testAPI, b *browser, _ int) *http.Response {
			return b.enter("ana@x.com", goodSecret)
		}},
		"creating an account": {http.StatusCreated, func(t *testing.T, api *testAPI, b *browser, i int) *http.Response {
			token := "invite-" + strconv.Itoa(i)
			api.invite(t, token+"@x.com", token, time.Hour)
			return b.create(token, goodSecret)
		}},
		"setting a new password": {http.StatusNoContent, func(t *testing.T, api *testAPI, b *browser, i int) *http.Response {
			code := "reset-" + strconv.Itoa(i)
			api.exec(t, `DELETE FROM password_reset`)
			api.exec(t, `INSERT INTO password_reset VALUES ($1, sha256($2), now() + interval '1 hour')`,
				api.accountID(t, "ana@x.com"), []byte(code))
			return b.changePassword(code, newSecret)
		}},
		"opening an invite": {http.StatusOK, func(t *testing.T, api *testAPI, b *browser, i int) *http.Response {
			token := "invite-" + strconv.Itoa(i)
			api.invite(t, token+"@x.com", token, time.Hour)
			return b.check(token)
		}},
	} {
		t.Run(name, func(t *testing.T) {
			api := withAccount(t)
			defer api.insist(t)()
			b := api.browser(t)
			worked := 0
			for i := range tries {
				if response := person.try(t, api, b, i); response.StatusCode == person.want {
					worked++
				}
			}
			if worked != tries {
				t.Errorf("worked %d of %d times", worked, tries)
			}
		})
	}
}

func TestThirtyWrongPasswordsBlockOnlyThatAddressOnTheLogin(t *testing.T) {
	api := withAccount(t)
	attacker := api.browser(t)
	attacker.wrongLogins("alvo", 30)

	response := attacker.enter("ana@x.com", goodSecret)
	if got := api.failuresOf(t, "ana@x.com"); got != 0 {
		t.Errorf("a blocked address spent %d tries of the email", got)
	}
	wantBlocked(t, response)
	if response := api.browser(t).enter("ana@x.com", goodSecret); response.StatusCode != http.StatusOK {
		t.Errorf("another address answered %d", response.StatusCode)
	}
	// Each subject has its own count.
	api.invite(t, "bia@x.com", inviteToken, time.Hour)
	if response := attacker.check(inviteToken); response.StatusCode != http.StatusOK {
		t.Errorf("the login block reached the invite: %d", response.StatusCode)
	}
	wantDeadLink(t, attacker.changePassword(deadToken, newSecret))
}

// Otherwise an account of one's own would start the count again every 29 guesses.
func TestLoggingInErasesOnlyItsOwnAttempt(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)
	b.wrongLogins("alvo", 29)
	if response := b.enter("ana@x.com", goodSecret); response.StatusCode != http.StatusOK {
		t.Fatalf("the right password answered %d", response.StatusCode)
	}
	api.wantOriginAttempts(t, 29)
	b.wrongLogins("outro", 1)

	wantBlocked(t, b.enter("ana@x.com", goodSecret))
}

// Insisting on an email that is already blocked is still insisting.
func TestTryingABlockedEmailCountsAgainstTheAddress(t *testing.T) {
	api := withAccount(t)
	api.failedAt(t, "bia@x.com", 10, time.Minute)
	b := api.browser(t)
	for range 30 {
		b.enter("bia@x.com", wrongSecret)
	}

	wantBlocked(t, b.enter("ana@x.com", goodSecret))
}

func TestWhatIsNotAMistakeOfThePersonDoesNotCountAgainstTheAddress(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	b := api.browser(t)
	wrongFields(t, b.enter(blockedAna, ""))
	wantProblem(t, b.enter(blockedAna, wrongSecret, "Origin", "https://evil.test"), http.StatusForbidden, "origem_recusada")
	api.wantOriginAttempts(t, 0)

	owner.block(id)
	wantProblem(t, b.enter(blockedAna, goodSecret), http.StatusForbidden, "acesso_bloqueado")
	api.wantOriginAttempts(t, 0)

	api.exec(t, `UPDATE account SET password_hash = 'registro-estragado' WHERE id = $1`, id)
	wantProblem(t, b.enter(blockedAna, goodSecret), http.StatusInternalServerError, "erro_interno")
	api.wantOriginAttempts(t, 0)

	wantProblem(t, b.enter("ninguem@x.com", wrongSecret), http.StatusUnauthorized, "credenciais_invalidas")
	api.wantOriginAttempts(t, 1)
}

// A burst from one address must not get more tries than one request after the other would.
func TestManyRequestsAtOnceFromOneAddressStopAtTheLimit(t *testing.T) {
	const requests = 300
	for name, c := range map[string]struct {
		send   func(b *browser, i int) *http.Response
		status int
		limit  int
	}{
		"dead invites": {func(b *browser, _ int) *http.Response { return b.check(deadToken) }, http.StatusGone, 10},
		"dead password links": {func(b *browser, _ int) *http.Response {
			return b.changePassword(deadToken, newSecret)
		}, http.StatusGone, 10},
		"wrong passwords": {func(b *browser, i int) *http.Response {
			return b.enter("alvo"+strconv.Itoa(i)+"@x.com", wrongSecret)
		}, http.StatusUnauthorized, 30},
	} {
		t.Run(name, func(t *testing.T) {
			api := newAPI(t)
			b := api.browser(t)
			// Windows refuses hundreds of new connections in the same instant.
			connections := &http.Transport{MaxConnsPerHost: 100, MaxIdleConnsPerHost: 100}
			t.Cleanup(connections.CloseIdleConnections)
			b.client.Transport = connections
			start := make(chan struct{})
			statuses := make(chan int, requests)
			for i := range requests {
				go func() {
					<-start
					response := c.send(b, i)
					for response.Header.Get("Retry-After") == "1" {
						time.Sleep(20 * time.Millisecond)
						response = c.send(b, i)
					}
					statuses <- response.StatusCode
				}()
			}
			close(start)
			got := map[int]int{}
			for range requests {
				got[receive(t, statuses)]++
			}
			if want := map[int]int{c.status: c.limit, http.StatusTooManyRequests: requests - c.limit}; !maps.Equal(got, want) {
				t.Errorf("answers %v, want %v", got, want)
			}
			api.wantOriginAttempts(t, c.limit)
		})
	}
}

// Two copies of the API share the count, and one started later finds it: nothing of it is in memory.
func TestTheCountOfAnAddressIsSharedBetweenInstances(t *testing.T) {
	api := withAccount(t)
	api.invite(t, "bia@x.com", inviteToken, time.Hour)
	other := api.secondInstance(t)
	b := api.browser(t)
	b.wrongLogins("aqui", 15)
	b.through(other).wrongLogins("la", 15)
	b.refuse(b.address, 5)
	b.through(other).refuse(b.address, 5)

	for name, instance := range map[string]*testAPI{"first": api, "second": other, "restarted": api.restarted(t)} {
		t.Run(name, func(t *testing.T) {
			wantBlocked(t, b.through(instance).enter("ana@x.com", goodSecret))
			wantBlocked(t, b.through(instance).check(inviteToken))
		})
	}
}

// One left and two instances: without the lock on the origin, several requests count 29 at the same time.
func TestOneMistakeLeftIsOneEvenAcrossInstances(t *testing.T) {
	api := newAPI(t)
	other := api.secondInstance(t)
	var calculations atomic.Int32
	countVerifications(api, &calculations)
	countVerifications(other, &calculations)
	for round := range 10 {
		b := api.browser(t)
		b.wrongLogins(fmt.Sprintf("antes%d.", round), 29)
		calculations.Store(0)
		statuses := make(chan int, 4)
		start := make(chan struct{})
		for i := range 4 {
			instance := []*testAPI{api, other}[i%2]
			go func() {
				<-start
				statuses <- b.through(instance).enter(fmt.Sprintf("agora%d.%d@x.com", round, i), wrongSecret).StatusCode
			}()
		}
		close(start)
		got := map[int]int{}
		for range 4 {
			got[receive(t, statuses)]++
		}
		if checked := calculations.Load(); checked != 1 || got[http.StatusUnauthorized] != 1 || got[http.StatusTooManyRequests] != 3 {
			t.Fatalf("round %d: %d passwords checked and answers %v, want 1 check, one 401 and three 429", round+1, checked, got)
		}
	}
}

// What the caller writes in the header comes first, and our proxy adds the real address after it.
func TestForgedAddressesDoNotChangeTheOrigin(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)
	for i := range 30 {
		b.wrongLogins(fmt.Sprintf("alvo%d.", i), 1, "X-Forwarded-For", fmt.Sprintf("198.51.100.%d, %s", i, attackerIP))
	}

	wantBlocked(t, b.enter("ana@x.com", goodSecret, "X-Forwarded-For", "192.0.2.1, "+attackerIP))
	if response := b.enter("ana@x.com", goodSecret, "X-Forwarded-For", attackerIP+", "+otherIP); response.StatusCode != http.StatusOK {
		t.Errorf("writing the address of somebody else blocked them: %d", response.StatusCode)
	}
}

func TestOneIPv6HomeIsOneOrigin(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)
	for i := range 30 {
		b.wrongLogins(fmt.Sprintf("alvo%d.", i), 1, "X-Forwarded-For", fmt.Sprintf("2001:db8:1:2::%x", i+1))
	}

	wantBlocked(t, b.enter("ana@x.com", goodSecret, "X-Forwarded-For", "2001:db8:1:2:ffff::1"))
	if response := b.enter("ana@x.com", goodSecret, "X-Forwarded-For", "2001:db8:1:3::1"); response.StatusCode != http.StatusOK {
		t.Errorf("another home answered %d", response.StatusCode)
	}
}

// A database that does not answer must not keep the places, or four requests would stop every login.
func TestSlowDatabaseGivesTheCalculationPlacesBack(t *testing.T) {
	for name, table := range map[string]string{"looking for the account": "account", "counting the origin": "origin_attempt"} {
		t.Run(name, func(t *testing.T) {
			api := withAccount(t)
			release := api.hold(t, `LOCK TABLE `+table+` IN ACCESS EXCLUSIVE MODE`)
			start := time.Now()
			answers := make(chan *http.Response, hashingCeiling)
			for range hashingCeiling {
				b := api.browser(t)
				go func() { answers <- b.enter("ana@x.com", goodSecret) }()
			}
			for range hashingCeiling {
				wantProblem(t, receive(t, answers), http.StatusInternalServerError, "erro_interno")
			}
			if took := time.Since(start); took > 5*time.Second {
				t.Errorf("the places came back after %v", took)
			}
			release()

			if response := api.browser(t).enter("ana@x.com", goodSecret); response.StatusCode != http.StatusOK {
				t.Errorf("logging in afterwards answered %d", response.StatusCode)
			}
			api.wantOriginAttempts(t, 0)
		})
	}
}

// Who closes the page in the middle of a correct login made no mistake.
func TestLoginGivenUpHalfwayCountsNothing(t *testing.T) {
	api := withAccount(t)
	release := api.hold(t, `LOCK TABLE session IN SHARE MODE`)
	ctx, giveUp := context.WithCancel(t.Context())
	defer giveUp()
	body := object(t, map[string]any{"email": "ana@x.com", "senha": goodSecret})
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, api.url+passwordLoginPath, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	b := api.browser(t)
	request.Header.Set("X-Forwarded-For", b.address)
	ended := make(chan error, 1)
	go func() {
		response, err := b.client.Do(request)
		if err == nil {
			_ = response.Body.Close()
		}
		ended <- err
	}()
	api.waitForLocks(t, 1)
	api.wantOriginAttempts(t, 1)
	giveUp()
	if err := receive(t, ended); !errors.Is(err, context.Canceled) {
		t.Fatalf("the request ended with %v instead of being given up", err)
	}

	for deadline := time.Now().Add(5 * time.Second); api.count(t, "origin_attempt") > 0 && time.Now().Before(deadline); {
		time.Sleep(10 * time.Millisecond)
	}
	api.wantOriginAttempts(t, 0)
	release()
}

func TestPanicDuringTheCheckGivesThePlaceAndTheAttemptBack(t *testing.T) {
	api := withAccount(t)
	var broken atomic.Bool
	broken.Store(true)
	api.login.WrapVerify(func(verify func(string, string) (bool, error)) func(string, string) (bool, error) {
		return func(stored, password string) (bool, error) {
			if broken.Load() {
				panic("broken on purpose")
			}
			return verify(stored, password)
		}
	})
	b := api.browser(t)
	body := object(t, map[string]any{"email": "ana@x.com", "senha": goodSecret})
	for range hashingCeiling + 1 {
		request, err := http.NewRequestWithContext(t.Context(), http.MethodPost, api.url+passwordLoginPath, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set("X-Forwarded-For", b.address)
		// The server closes the connection of a panic, and that is how the test knows that it got there.
		if response, err := b.client.Do(request); err == nil {
			_ = response.Body.Close()
			t.Fatalf("answered %d instead of breaking", response.StatusCode)
		}
	}
	broken.Store(false)

	api.wantOriginAttempts(t, 0)
	if response := b.enter("ana@x.com", goodSecret); response.StatusCode != http.StatusOK {
		t.Errorf("logging in afterwards answered %d", response.StatusCode)
	}
}

// The table is about networks. A column that ties it to a person would have to be erased with the account.
func TestOriginAttemptsKeepNeitherThePersonNorTheOpenAddress(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)
	b.wrongPasswords("ana@x.com", 1)
	b.refuse(b.address, 1)

	columns := api.list(t, `SELECT column_name::text FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = 'origin_attempt' ORDER BY ordinal_position`)
	if want := []string{"id", "scope", "origin_hash", "created_at"}; !slices.Equal(columns, want) {
		t.Errorf("columns %v, want %v", columns, want)
	}
	api.wantOriginAttempts(t, 2)
	if everything := fmt.Sprint(api.everyRow(t)) + api.logs.String(); strings.Contains(everything, b.address) {
		t.Error("the open address is in the database or in the log")
	}
	// The column keeps bytes, which the search above shows as hexadecimal.
	raw := netip.MustParseAddr(b.address).AsSlice()
	for _, stored := range api.list(t, `SELECT encode(origin_hash, 'hex') FROM origin_attempt`) {
		hash, err := hex.DecodeString(stored)
		if err != nil {
			t.Fatal(err)
		}
		if len(hash) != sha256.Size || bytes.Contains(hash, []byte(b.address)) || bytes.Contains(hash, raw) {
			t.Errorf("%q is not a hash of the address", hash)
		}
	}
}
