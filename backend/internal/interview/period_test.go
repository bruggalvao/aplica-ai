package interview_test

import (
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"testing"
	"time"

	interviews "github.com/lucasmarujo/FastApply/backend/internal/interview"
)

func period(since, until int64) string {
	return fmt.Sprintf("?de=%d&ate=%d", since, until)
}

func (p *person) inPeriod(query string) page {
	p.t.Helper()
	return want[page](p.t, p.do(http.MethodGet, path+query, ""), http.StatusOK)
}

func (p *person) wantInPeriod(query string, expected ...interview) {
	p.t.Helper()
	listed := p.inPeriod(query)
	if !slices.Equal(ids(listed.Items), ids(expected)) || listed.Total != len(expected) || listed.Count != len(expected) {
		p.t.Errorf("%s listed %v (total %d), want %v", query, ids(listed.Items), listed.Total, ids(expected))
	}
}

func day(d int) (int64, int64) {
	return at(2026, time.December, d, 0, 0), at(2026, time.December, d+1, 0, 0)
}

func TestPeriodHoldsWhatTouchesIt(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	acme := maria.apply("Acme")
	acrossMidnight := maria.schedule(acme.ID, at(2026, time.December, 20, 23, 30), 60)
	morning := maria.schedule(acme.ID, at(2026, time.December, 21, 9, 0), 30)
	endsAtMidnight := maria.schedule(acme.ID, at(2026, time.December, 20, 23, 0), 60)
	longest := maria.schedule(acme.ID, at(2026, time.December, 21, 17, 0), 480)
	api.login(t, "joao").schedule(api.login(t, "joao").apply("Globex").ID, at(2026, time.December, 21, 10, 0), 60)

	maria.wantInPeriod(period(day(20)), endsAtMidnight, acrossMidnight)
	maria.wantInPeriod(period(day(21)), acrossMidnight, morning, longest)
	maria.wantInPeriod(period(day(22)), longest)
	maria.wantInPeriod(period(at(2026, time.December, 22, 1, 0), at(2026, time.December, 22, 2, 0)))
	// Starts exactly when the period ends.
	maria.wantInPeriod(period(at(2026, time.December, 21, 8, 0), at(2026, time.December, 21, 9, 0)))
	maria.wantInPeriod(period(at(2026, time.December, 21, 8, 0), at(2026, time.December, 21, 9, 0)+1), morning)
	// Ends exactly when the period starts.
	maria.wantInPeriod(period(at(2026, time.December, 21, 9, 30), at(2026, time.December, 21, 12, 0)))
	maria.wantInPeriod(period(at(2026, time.December, 21, 9, 30)-1, at(2026, time.December, 21, 12, 0)), morning)
	// Began 7 hours before the period starts.
	maria.wantInPeriod(period(at(2026, time.December, 22, 0, 0), at(2026, time.December, 22, 0, 59)), longest)
}

func TestPeriodComesInOrderOfStartAndLeavesCancelledOut(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	acme, globex := maria.apply("Acme"), maria.apply("Globex")
	late := maria.schedule(acme.ID, at(2026, time.December, 20, 16, 0), 30)
	first := maria.schedule(globex.ID, at(2026, time.December, 20, 9, 0), 30)
	tieA := maria.schedule(acme.ID, at(2026, time.December, 20, 11, 0), 30)
	tieB := maria.schedule(globex.ID, at(2026, time.December, 20, 11, 0), 30)
	cancelled := maria.schedule(acme.ID, at(2026, time.December, 20, 14, 0), 30)
	api.exec(t, "UPDATE interview SET cancelled = true WHERE id = $1", cancelled.ID)

	tied := []interview{tieA, tieB}
	slices.SortFunc(tied, func(a, b interview) int { return compare(a.ID, b.ID) })
	maria.wantInPeriod(period(day(20)), first, tied[0], tied[1], late)
	maria.wantInPeriod(period(day(20))+"&incluirCanceladas=false", first, tied[0], tied[1], late)
	maria.wantInPeriod(period(day(20))+"&incluirCanceladas=true", first, tied[0], tied[1], cancelled, late)
}

func compare(a, b string) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

func TestPeriodPageAgreesWithItsTotalWhileOthersWrite(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	acme := maria.apply("Acme")
	first := maria.schedule(acme.ID, at(2026, time.December, 20, 9, 0), 45)
	var written []interview
	interviews.WriteAfterCount(t, func() {
		if len(written) == 0 {
			written = append(written, maria.schedule(acme.ID, at(2026, time.December, 20, 15, 0), 45))
		}
	})

	listed := maria.inPeriod(period(day(20)))
	if !slices.Equal(ids(listed.Items), ids([]interview{first})) || listed.Count != 1 || listed.Total != 1 || listed.TotalPages != 1 {
		t.Errorf("listed %v with total %d, want only the interview that was there when the reading began", ids(listed.Items), listed.Total)
	}
	maria.wantInPeriod(period(day(20)), first, written[0])
}

func TestPeriodPages(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	type summary struct{ number, limit, count, total, pages int }
	check := func(query string, expected summary) page {
		t.Helper()
		listed := maria.inPeriod(query)
		got := summary{listed.Number, listed.Limit, listed.Count, listed.Total, listed.TotalPages}
		if got != expected || len(listed.Items) != expected.count {
			t.Errorf("%q = %+v, want %+v", query, got, expected)
		}
		return listed
	}
	december := period(at(2026, time.December, 1, 0, 0), at(2027, time.January, 1, 0, 0))
	check(december, summary{1, 100, 0, 0, 0})

	acme := maria.apply("Acme")
	api.exec(t, `INSERT INTO interview (account_id, application_id, idempotency_key, request_hash, title, starts_at, minutes, time_zone, updated_at)
		SELECT account_id, id, 'k' || n, '', 'Conversa', $2::timestamptz + n * interval '1 hour', 30, 'UTC', now()
		FROM application, generate_series(0, 104) n WHERE id = $1`, acme.ID, time.UnixMilli(at(2026, time.December, 1, 0, 0)))

	seen := map[string]bool{}
	for _, listed := range []page{check(december, summary{1, 100, 100, 105, 2}), check(december+"&pagina=2", summary{2, 100, 5, 105, 2})} {
		for _, item := range listed.Items {
			seen[item.ID] = true
		}
	}
	if len(seen) != 105 {
		t.Errorf("the pages showed %d different interviews, want 105", len(seen))
	}
	check(december+"&pagina=3", summary{3, 100, 0, 105, 2})
	check(december+"&limite=10&pagina=11", summary{11, 10, 5, 105, 11})
	check(december+"&limite=100&pagina=1000000", summary{1000000, 100, 0, 105, 2})
}

func TestWrongPeriodsAreRefused(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	since := at(2026, time.December, 1, 0, 0)
	days := func(n int) int64 { return since + int64(n)*24*int64(time.Hour/time.Millisecond) }
	for query, fields := range map[string][]string{
		"":                       {"de", "ate"},
		period(since, since):     {"ate"},
		period(since, since-1):   {"ate"},
		period(since, days(367)): {"ate"},
		// The difference of these two overflows a Duration into a few milliseconds.
		period(946778400000, 19393522473710):              {"ate"},
		period(9000000000000000000, 9000000000003600000):  {"de", "ate"},
		period(-9000000000000000, -8999999996400000):      {"de", "ate"},
		period(-9223372036854775808, 9223372036854775807): {"de", "ate"},
		"?de=ontem&ate=" + strconv.FormatInt(since, 10):   {"de"},
		"?de=" + strconv.FormatInt(since, 10):             {"ate"},
		period(since, days(1)) + "&limite=101":            {"limite"},
		period(since, days(1)) + "&limite=0":              {"limite"},
		period(since, days(1)) + "&pagina=0":              {"pagina"},
		period(since, days(1)) + "&pagina=1000001":        {"pagina"},
		period(since, days(1)) + "&incluirCanceladas=sim": {"incluirCanceladas"},
		"?de=%zz": nil,
	} {
		t.Run(query, func(t *testing.T) {
			wantProblem(t, maria.do(http.MethodGet, path+query, ""), http.StatusBadRequest, "dados_invalidos", fields...)
		})
	}
	maria.wantInPeriod(period(since, days(366)))
	maria.wantInPeriod(period(since, since+1))
}

func TestPeriodNeedsASession(t *testing.T) {
	api := newAPI(t)
	visitor := &person{t: t, api: api}
	wantProblem(t, visitor.do(http.MethodGet, path+period(day(20)), ""), http.StatusUnauthorized, "sem_sessao")
}
