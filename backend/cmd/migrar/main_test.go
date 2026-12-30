package main

import (
	"bytes"
	"errors"
	"net/url"
	"strings"
	"testing"

	"github.com/lucasmarujo/FastApply/backend/internal/database"
	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
)

// call runs the command and returns everything a person would see.
func call(t *testing.T, address string, args ...string) (string, error) {
	t.Helper()
	var out bytes.Buffer
	err := run(t.Context(), &out, args, func(name string) string {
		if name != varDirectURL {
			t.Errorf("read %s, want only %s", name, varDirectURL)
		}
		return address
	})
	if err != nil {
		out.WriteString(err.Error())
	}
	return out.String(), err
}

func pendingIn(t *testing.T, address string) (pending []string, tables int) {
	t.Helper()
	pool, err := database.Connect(t.Context(), address)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM pg_tables WHERE schemaname = 'public'`).Scan(&tables); err != nil {
		t.Fatal(err)
	}
	if pending, err = database.Pending(t.Context(), pool); err != nil {
		t.Fatal(err)
	}
	return pending, tables
}

func TestWithoutAplicarItOnlyShowsWhatIsPending(t *testing.T) {
	address := databasetest.URL(t)
	parsed, err := url.Parse(address)
	if err != nil {
		t.Fatal(err)
	}

	said, err := call(t, address)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{strings.TrimPrefix(parsed.Path, "/"), parsed.Hostname(), "00001_account_and_session.sql", "00011_tentativa_por_origem.sql", "--aplicar"} {
		if !strings.Contains(said, want) {
			t.Errorf("%q is missing in:\n%s", want, said)
		}
	}
	if _, tables := pendingIn(t, address); tables != 0 {
		t.Errorf("it created %d tables", tables)
	}
}

func TestAplicarAppliesEverythingOnce(t *testing.T) {
	address := databasetest.URL(t)
	if said, err := call(t, address, "--aplicar"); err != nil {
		t.Fatal(said)
	}
	if pending, _ := pendingIn(t, address); len(pending) != 0 {
		t.Errorf("still pending: %v", pending)
	}

	for _, args := range [][]string{nil, {"--aplicar"}} {
		said, err := call(t, address, args...)
		if err != nil || !strings.Contains(said, "Nada para aplicar") {
			t.Errorf("%v: got %q and %v", args, said, err)
		}
	}
}

// goose holds a session lock, and Neon's shared connection may hand each command to another session.
func TestTheSharedConnectionIsRefusedBeforeConnecting(t *testing.T) {
	for _, address := range []string{
		"postgres://secret-user:secret-password@ep-example-pooler.sa-east-1.aws.neon.tech/app",
		"postgres://secret-user:secret-password@EP-EXAMPLE-POOLER.sa-east-1.aws.neon.tech/app",
		"host=ep-example-pooler.sa-east-1.aws.neon.tech user=secret-user password=secret-password dbname=app",
		"postgres://secret-user:secret-password@/app?host=ep-example-pooler.sa-east-1.aws.neon.tech",
		"postgres://secret-user:secret-password@127.0.0.1:1,ep-example-pooler.sa-east-1.aws.neon.tech:1/app",
	} {
		said, err := call(t, address, "--aplicar")
		if err == nil || !strings.Contains(said, "-pooler") {
			t.Errorf("got %q and %v, want a refusal that names -pooler", said, err)
		}
		if strings.Contains(said, "secret") {
			t.Errorf("it shows the user or the password: %s", said)
		}
	}
}

func TestErrorsNeverShowTheUserOrThePassword(t *testing.T) {
	for name, address := range map[string]string{
		"empty":       "",
		"unreachable": "postgres://secret-user:secret-password@127.0.0.1:1/app",
		"malformed":   "postgres://secret-user:secret-password@[app",
		"bad port":    "postgres://secret-user:secret-password@127.0.0.1:porta/app",
	} {
		said, err := call(t, address)
		if err == nil {
			t.Errorf("%s: expected an error", name)
		}
		if strings.Contains(said, "secret") {
			t.Errorf("%s: it shows the user or the password: %s", name, said)
		}
		if !strings.Contains(said, varDirectURL) {
			t.Errorf("%s: %q does not name %s", name, said, varDirectURL)
		}
	}
}

// Without this refusal, the command would try the default database of whoever runs it.
func TestABlankAddressIsRefusedWithoutTryingToConnect(t *testing.T) {
	for _, address := range []string{"", " ", "\r\n"} {
		if _, err := call(t, address, "--aplicar"); !errors.Is(err, errAddress) {
			t.Errorf("%q: got %v, want errAddress", address, err)
		}
	}
}

func TestAnUnknownArgumentIsRefused(t *testing.T) {
	address := databasetest.URL(t)
	for _, args := range [][]string{{"--aplica"}, {"aplicar"}, {"--aplicar", "production"}, {address}} {
		said, err := call(t, address, args...)
		if err == nil {
			t.Errorf("%v: expected an error", args)
		}
		if strings.Contains(said, "postgres://") {
			t.Errorf("it repeats an address typed by mistake: %s", said)
		}
	}
	if _, tables := pendingIn(t, address); tables != 0 {
		t.Errorf("it created %d tables", tables)
	}
}
