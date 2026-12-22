package interview_test

import (
	"net/http"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestScheduledInterviewIsSavedAndShown(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	acme := maria.apply("Acme")
	body := fields(acme.ID, at(2026, time.December, 20, 15, 0), 45)
	body["titulo"] = "  Conversa com RH  "
	created := want[interview](t, maria.post(body, newKey()), http.StatusCreated)

	expected := interview{
		ID: created.ID, ApplicationID: acme.ID, Title: "Conversa com RH", StartsAt: at(2026, time.December, 20, 15, 0),
		Minutes: 45, TimeZone: saoPaulo, UpdatedAt: created.UpdatedAt,
	}
	if created.UpdatedAt == 0 || !reflect.DeepEqual(created, expected) {
		t.Errorf("created %+v, want %+v", created, expected)
	}
	if shown := maria.show(created.ID); !reflect.DeepEqual(shown, created) {
		t.Errorf("shown %+v, want %+v", shown, created)
	}
	if listed := maria.ofApplication(acme.ID); !reflect.DeepEqual(listed, []interview{created}) {
		t.Errorf("the application lists %+v", listed)
	}
	if other := maria.ofApplication(maria.apply("Globex").ID); len(other) != 0 {
		t.Errorf("another application lists %+v", other)
	}
}

func TestInterviewsOfAnApplicationComeInOrderOfStart(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	acme := maria.apply("Acme")
	final := maria.schedule(acme.ID, at(2026, time.December, 22, 10, 0), 60)
	screening := maria.schedule(acme.ID, at(2026, time.December, 18, 15, 0), 30)
	clash := maria.schedule(acme.ID, at(2026, time.December, 18, 15, 0), 30)
	api.exec(t, "UPDATE interview SET cancelled = true WHERE id = $1", final.ID)

	tied := []string{screening.ID, clash.ID}
	slices.Sort(tied)
	if listed := ids(maria.ofApplication(acme.ID)); !slices.Equal(listed, append(tied, final.ID)) {
		t.Errorf("listed %v, want %v then %s", listed, tied, final.ID)
	}
}

func TestSameSendingArrivingTwiceKeepsOneInterview(t *testing.T) {
	api := newAPI(t)
	maria, joao := api.login(t, "maria"), api.login(t, "joao")
	acme := maria.apply("Acme")
	body := fields(acme.ID, at(2026, time.December, 20, 15, 0), 45)

	first := want[interview](t, maria.post(body, "same"), http.StatusCreated)
	if again := want[interview](t, maria.post(body, "same"), http.StatusOK); !reflect.DeepEqual(again, first) {
		t.Errorf("the second sending returned %+v, want %+v", again, first)
	}
	api.wantStored(t, 1)

	// The key of an application does not count for an interview.
	maria.do(http.MethodPost, "/v1/applications", `{"empresa":"Globex","cargo":"Dev","plataforma":"Gupy"}`, "Idempotency-Key", "shared")
	want[interview](t, maria.post(body, "shared"), http.StatusCreated)
	want[interview](t, joao.post(fields(joao.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45), "same"), http.StatusCreated)
	api.wantStored(t, 3)
}

func TestRepeatingTheFirstSendingAfterAChangeReturnsTheInterviewAsItIs(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	body := fields(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)
	first := want[interview](t, maria.post(body, "same"), http.StatusCreated)
	api.exec(t, "UPDATE interview SET starts_at = starts_at + interval '1 day', minutes = 60, cancelled = true WHERE id = $1", first.ID)

	again := want[interview](t, maria.post(body, "same"), http.StatusOK)
	if again.ID != first.ID || again.Minutes != 60 || !again.Cancelled {
		t.Errorf("the retry returned %+v, want the interview as it is now", again)
	}
	api.wantStored(t, 1)
}

func TestSimultaneousSendingsKeepOneInterview(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	body := fields(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)
	statuses := make([]int, 10)
	var group sync.WaitGroup
	for i := range statuses {
		group.Go(func() { statuses[i] = maria.post(body, "same").StatusCode })
	}
	group.Wait()
	slices.Sort(statuses)
	if statuses[0] != http.StatusOK || statuses[8] != http.StatusOK || statuses[9] != http.StatusCreated {
		t.Errorf("the answers were %v, want one 201 and the others 200", statuses)
	}
	api.wantStored(t, 1)
}

func TestReusedKeyWithOtherDataIsRefused(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	acme, globex := maria.apply("Acme"), maria.apply("Globex")
	body := fields(acme.ID, at(2026, time.December, 20, 15, 0), 45)
	first := want[interview](t, maria.post(body, "same"), http.StatusCreated)

	for name, change := range map[string]func(map[string]any){
		"application": func(b map[string]any) { b["candidaturaId"] = globex.ID },
		"title":       func(b map[string]any) { b["titulo"] = "Outra" },
		"start":       func(b map[string]any) { b["inicio"] = at(2026, time.December, 20, 16, 0) },
		"minutes":     func(b map[string]any) { b["minutos"] = 60 },
		"zone":        func(b map[string]any) { b["fuso"] = "UTC" },
	} {
		t.Run(name, func(t *testing.T) {
			other := fields(acme.ID, at(2026, time.December, 20, 15, 0), 45)
			change(other)
			wantProblem(t, maria.post(other, "same"), http.StatusConflict, "conflito")
		})
	}
	api.wantStored(t, 1)
	if shown := maria.show(first.ID); !reflect.DeepEqual(shown, first) {
		t.Errorf("the first interview changed to %+v", shown)
	}
}

func TestWrongFieldsAreNamedAndNothingIsSaved(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	acme := maria.apply("Acme")
	start := at(2026, time.December, 20, 15, 0)
	with := func(name string, value any) map[string]any {
		body := fields(acme.ID, start, 45)
		if value == nil {
			delete(body, name)
		} else {
			body[name] = value
		}
		return body
	}
	for name, test := range map[string]struct {
		body   map[string]any
		fields []string
	}{
		"nothing sent":         {map[string]any{}, []string{"candidaturaId", "titulo", "inicio", "minutos", "fuso"}},
		"4 minutes":            {with("minutos", 4), []string{"minutos"}},
		"481 minutes":          {with("minutos", 481), []string{"minutos"}},
		"half minute":          {with("minutos", 30.5), []string{"minutos"}},
		"minutes as text":      {with("minutos", "30"), []string{"minutos"}},
		"no minutes":           {with("minutos", nil), []string{"minutos"}},
		"blank title":          {with("titulo", "   "), []string{"titulo"}},
		"long title":           {with("titulo", strings.Repeat("ã", 201)), []string{"titulo"}},
		"title in two lines":   {with("titulo", "Conversa\ncom RH"), []string{"titulo"}},
		"zone in lower case":   {with("fuso", "america/sao_paulo"), []string{"fuso"}},
		"server zone":          {with("fuso", "Local"), []string{"fuso"}},
		"empty zone":           {with("fuso", ""), []string{"fuso"}},
		"offset":               {with("fuso", "-03:00"), []string{"fuso"}},
		"unknown zone":         {with("fuso", "America/Atlantida"), []string{"fuso"}},
		"start in 1999":        {with("inicio", at(1999, time.June, 1, 15, 0)), []string{"inicio"}},
		"start in three years": {with("inicio", time.Now().AddDate(3, 0, 0).UnixMilli()), []string{"inicio"}},
		"start as text":        {with("inicio", "amanhã"), []string{"inicio"}},
		"bad application":      {with("candidaturaId", "x"), []string{"candidaturaId"}},
		"no application":       {with("candidaturaId", "00000000-0000-7000-8000-000000000000"), []string{"candidaturaId"}},
	} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, maria.post(test.body, newKey()), http.StatusUnprocessableEntity, "validacao_falhou", test.fields...)
		})
	}
	api.wantStored(t, 0)

	for name, body := range map[string]map[string]any{
		"5 minutes":      with("minutos", 5),
		"480 minutes":    with("minutos", 480),
		"UTC":            with("fuso", "UTC"),
		"another zone":   with("fuso", "America/Argentina/Buenos_Aires"),
		"yesterday":      with("inicio", time.Now().AddDate(0, 0, -1).UnixMilli()),
		"200 characters": with("titulo", strings.Repeat("ã", 200)),
	} {
		t.Run(name, func(t *testing.T) {
			want[interview](t, maria.post(body, newKey()), http.StatusCreated)
		})
	}
}

func TestApplicationDeletedWhileSchedulingIsNamed(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	acme := maria.apply("Acme")
	// The trigger deletes the application after the API found it and before the interview is saved.
	api.exec(t, `CREATE FUNCTION delete_application() RETURNS trigger LANGUAGE plpgsql AS $$
		BEGIN DELETE FROM application WHERE id = NEW.application_id; RETURN NEW; END $$`)
	api.exec(t, "CREATE TRIGGER delete_application BEFORE INSERT ON interview FOR EACH ROW EXECUTE FUNCTION delete_application()")

	response := maria.post(fields(acme.ID, at(2026, time.December, 20, 15, 0), 45), newKey())
	wantProblem(t, response, http.StatusUnprocessableEntity, "validacao_falhou", "candidaturaId")
	api.wantStored(t, 0)
}

func TestUnreadableRequestsSaveNothing(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	valid := toJSON(t, fields(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45))
	for name, body := range map[string]string{"empty": "", "not JSON": "titulo=Oi", "cut short": valid[:20], "list": "[" + valid + "]"} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, maria.do(http.MethodPost, path, body, "Idempotency-Key", newKey()), http.StatusBadRequest, "dados_invalidos")
		})
	}
	for name, key := range map[string]string{"missing key": "", "key with space": "a b", "long key": strings.Repeat("k", 201)} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, maria.do(http.MethodPost, path, valid, "Idempotency-Key", key), http.StatusBadRequest, "dados_invalidos", "Idempotency-Key")
		})
	}
	padded := valid + strings.Repeat(" ", 128<<10-len(valid)+1)
	wantProblem(t, maria.do(http.MethodPost, path, padded, "Idempotency-Key", newKey()), http.StatusRequestEntityTooLarge, "pedido_grande")
	api.wantStored(t, 0)
}

func TestGeneratedFieldsInTheBodyAreIgnored(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	body := fields(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)
	body["id"], body["cancelada"], body["atualizadaEm"] = "x", true, 1
	created := want[interview](t, maria.post(body, newKey()), http.StatusCreated)
	if created.ID == "x" || created.Cancelled || created.UpdatedAt == 1 {
		t.Errorf("the body chose generated fields: %+v", created)
	}
}

func TestAccountsDoNotSeeEachOthersInterviews(t *testing.T) {
	api := newAPI(t)
	maria, joao := api.login(t, "maria"), api.login(t, "joao")
	hers := maria.apply("Acme")
	scheduled := maria.schedule(hers.ID, at(2026, time.December, 20, 15, 0), 45)

	wantProblem(t, joao.post(fields(hers.ID, at(2026, time.December, 21, 15, 0), 45), newKey()), http.StatusUnprocessableEntity, "validacao_falhou", "candidaturaId")
	for name, id := range map[string]string{"someone else's": scheduled.ID, "unknown": "00000000-0000-7000-8000-000000000000", "malformed": "x"} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, joao.do(http.MethodGet, path+"/"+id, ""), http.StatusNotFound, "nao_encontrado")
		})
	}
	for name, id := range map[string]string{"someone else's": hers.ID, "unknown": "00000000-0000-7000-8000-000000000000", "malformed": "x"} {
		t.Run("application "+name, func(t *testing.T) {
			wantProblem(t, joao.do(http.MethodGet, "/v1/applications/"+id+"/interviews", ""), http.StatusNotFound, "nao_encontrado")
		})
	}
	joao.wantInPeriod(period(day(20)) + "&incluirCanceladas=true")
	maria.wantInPeriod(period(day(20)), scheduled)
	api.wantStored(t, 1)
}

func TestTheDatabaseKeepsAnInterviewInItsOwnAccount(t *testing.T) {
	api := newAPI(t)
	hers, his := api.login(t, "maria").apply("Acme"), api.login(t, "joao").apply("Globex")
	var joaoID string
	if err := api.pool.QueryRow(t.Context(), "SELECT account_id FROM application WHERE id = $1", his.ID).Scan(&joaoID); err != nil {
		t.Fatal(err)
	}
	_, err := api.pool.Exec(t.Context(), `INSERT INTO interview (account_id, application_id, idempotency_key, request_hash, title, starts_at, minutes, time_zone, updated_at)
		VALUES ($1, $2, 'k', '', 'x', now(), 30, 'UTC', now())`, joaoID, hers.ID)
	if err == nil {
		t.Error("the database linked an interview to another account's application")
	}
}

func TestSchedulingLeavesTheApplicationAsItWas(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	acme := maria.apply("Acme")
	maria.schedule(acme.ID, at(2026, time.December, 20, 15, 0), 45)
	if now := maria.showApplication(acme.ID); !reflect.DeepEqual(now, acme) {
		t.Errorf("the application became %+v, want %+v", now, acme)
	}
}

func TestInterviewsNeedASessionAndTheSameSite(t *testing.T) {
	api := newAPI(t)
	visitor, maria := &person{t: t, api: api}, api.login(t, "maria")
	acme := maria.apply("Acme")
	scheduled := maria.schedule(acme.ID, at(2026, time.December, 20, 15, 0), 45)
	body := fields(acme.ID, at(2026, time.December, 21, 15, 0), 45)

	wantProblem(t, visitor.post(body, newKey()), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, visitor.do(http.MethodGet, path+"/"+scheduled.ID, ""), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, visitor.do(http.MethodGet, "/v1/applications/"+acme.ID+"/interviews", ""), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, visitor.do(http.MethodGet, path+period(day(20)), ""), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, visitor.reschedule(scheduled.ID, moved(scheduled, at(2026, time.December, 21, 15, 0), 45)), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, visitor.cancel(scheduled.ID, cancelling(scheduled, true)), http.StatusUnauthorized, "sem_sessao")

	crossSite := []string{"Origin", "https://outro.test", "Sec-Fetch-Site", "cross-site"}
	elsewhere := maria.do(http.MethodPost, path, toJSON(t, body), append([]string{"Idempotency-Key", newKey()}, crossSite...)...)
	wantProblem(t, elsewhere, http.StatusForbidden, "origem_recusada")
	rescheduled := maria.do(http.MethodPatch, path+"/"+scheduled.ID, toJSON(t, moved(scheduled, at(2026, time.December, 21, 15, 0), 45)), crossSite...)
	wantProblem(t, rescheduled, http.StatusForbidden, "origem_recusada")
	cancelled := maria.do(http.MethodPatch, path+"/"+scheduled.ID+"/cancel", toJSON(t, cancelling(scheduled, true)), crossSite...)
	wantProblem(t, cancelled, http.StatusForbidden, "origem_recusada")
	api.wantStored(t, 1)
	maria.wantUnchanged(scheduled)
}

func TestLogsHoldNothingAboutTheInterview(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	acme := maria.apply("Acme")
	body := fields(acme.ID, at(2026, time.December, 20, 15, 0), 45)
	body["titulo"], body["fuso"] = "segredo-titulo", "Pacific/Pitcairn"
	maria.post(body, "segredo-chave")
	maria.post(body, "segredo-chave")
	body["titulo"] = "segredo-outro"
	maria.post(body, "segredo-chave")

	api.exec(t, "ALTER TABLE interview ADD CHECK (title <> 'segredo-falha')")
	body["titulo"] = "segredo-falha"
	wantProblem(t, maria.post(body, "segredo-chave-2"), http.StatusInternalServerError, "erro_interno")

	logs := api.logs.String()
	for _, secret := range []string{"segredo", "Pitcairn", "1797"} {
		if strings.Contains(logs, secret) {
			t.Errorf("the logs show %q:\n%s", secret, logs)
		}
	}
	if !strings.Contains(logs, "o pedido falhou") {
		t.Errorf("the logs miss the failure:\n%s", logs)
	}
}
