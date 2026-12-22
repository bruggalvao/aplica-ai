package auth_test

import (
	"io"
	"net/http"
	"net/url"
	"testing"
)

const (
	logoutPath   = "/v1/auth/logout"
	sessionsPath = "/v1/sessions"
)

type session struct {
	ID        string `json:"id"`
	UserAgent string `json:"navegador"`
	Current   bool   `json:"atual"`
}

func (b *browser) sessions() []session {
	b.t.Helper()
	return decode[[]session](b.t, b.wantStatus(http.StatusOK, http.MethodGet, sessionsPath))
}

func TestLogoutEndsOnlyThisSession(t *testing.T) {
	api := newAPI(t)
	phone, laptop := api.browser(t), api.browser(t)
	phone.login(maria)
	laptop.login(maria)
	token := phone.cookie("fa_sessao")

	phone.wantStatus(http.StatusNoContent, http.MethodPost, logoutPath)
	if phone.cookie("fa_sessao") != "" {
		t.Error("the cookie is still there")
	}
	stolen := api.browser(t)
	wantProblem(t, stolen.do(http.MethodGet, accountPath, "Cookie", "fa_sessao="+token), http.StatusUnauthorized, "sem_sessao")
	laptop.account()
}

func TestSessionsListShowsOnlyLiveSessionsOfTheAccountNewestFirst(t *testing.T) {
	api := newAPI(t)
	phone, laptop, other, expired := api.browser(t), api.browser(t), api.browser(t), api.browser(t)
	expired.login(maria)
	api.exec(t, `UPDATE session SET expires_at = now() - interval '1 second'`)
	other.login(joao)
	phone.login(maria)
	laptop.login(maria)

	fromLaptop, fromPhone := laptop.sessions(), phone.sessions()
	if len(fromLaptop) != 2 || !fromLaptop[0].Current || fromLaptop[1].Current {
		t.Errorf("laptop sees %+v", fromLaptop)
	}
	if len(fromPhone) != 2 || fromPhone[0].Current || !fromPhone[1].Current {
		t.Errorf("phone sees %+v", fromPhone)
	}
	if len(other.sessions()) != 1 {
		t.Error("the other account sees sessions that are not theirs")
	}
}

func TestAccountsCannotEndEachOthersSessions(t *testing.T) {
	api := newAPI(t)
	owner, intruder := api.browser(t), api.browser(t)
	owner.login(maria)
	intruder.login(joao)

	var answers []string
	for _, id := range []string{owner.sessions()[0].ID, "01a275da-ccea-77a1-a09b-000000000000", "not-an-id", "'; DROP TABLE session; --"} {
		request := intruder.do(http.MethodDelete, sessionsPath+"/"+url.PathEscape(id))
		body, err := io.ReadAll(request.Body)
		if err != nil {
			t.Fatal(err)
		}
		if request.StatusCode != http.StatusNotFound {
			t.Errorf("ending %q answered %d", id, request.StatusCode)
		}
		answers = append(answers, string(body))
	}
	for _, answer := range answers {
		if answer != answers[0] {
			t.Errorf("the answers differ: %q and %q", answer, answers[0])
		}
	}
	owner.account()
}

func TestPersonEndsAnotherOfTheirSessions(t *testing.T) {
	api := newAPI(t)
	phone, laptop := api.browser(t), api.browser(t)
	phone.login(maria)
	laptop.login(maria)

	laptop.wantStatus(http.StatusNoContent, http.MethodDelete, sessionsPath+"/"+phone.sessions()[1].ID)
	wantProblem(t, phone.do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
	laptop.account()
}

func TestOtherWebsitesCannotActForThePerson(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)
	own := sessionsPath + "/" + b.sessions()[0].ID

	for _, headers := range [][]string{
		{"Origin", "https://evil.test", "Sec-Fetch-Site", "cross-site"},
		{"Origin", "https://evil.test"},
		{"Origin", "null", "Sec-Fetch-Site", "cross-site"},
	} {
		wantProblem(t, b.do(http.MethodPost, logoutPath, headers...), http.StatusForbidden, "origem_recusada")
		wantProblem(t, b.do(http.MethodDelete, own, headers...), http.StatusForbidden, "origem_recusada")
	}
	b.account()

	b.wantStatus(http.StatusNoContent, http.MethodPost, logoutPath, "Origin", portal, "Sec-Fetch-Site", "same-site")
}

func TestAccessRoutesNeedASession(t *testing.T) {
	b := newAPI(t).browser(t)
	wantProblem(t, b.do(http.MethodPost, logoutPath), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, b.do(http.MethodGet, sessionsPath), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, b.do(http.MethodDelete, sessionsPath+"/x"), http.StatusUnauthorized, "sem_sessao")
}
