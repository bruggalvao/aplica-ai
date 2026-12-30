package main

import (
	"errors"
	"net"
	"testing"

	"github.com/lucasmarujo/FastApply/backend/internal/config"
	"github.com/lucasmarujo/FastApply/backend/internal/database"
	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
)

func tables(t *testing.T, url string) (count int) {
	t.Helper()
	pool, err := database.Connect(t.Context(), url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM pg_tables WHERE schemaname = 'public'`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

// In production the database only changes with someone looking. A copy of the API that starts must never migrate it.
func TestInProductionTheAPIDoesNotStartNorMigrateWithPendingMigrations(t *testing.T) {
	// A taken port: an API that wrongly gets past the database stops here instead of serving forever.
	taken, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = taken.Close() }()
	url := databasetest.URL(t)
	for name, value := range map[string]string{
		config.VarEndereco: taken.Addr().String(), config.VarEnvironment: "", config.VarDatabaseURL: url, config.VarProxies: "2",
		config.VarPublicURL: "https://app.exemplo", config.VarPortalURL: "https://app.exemplo",
		config.VarOwnerEmail: "", config.VarOwnerCode: "", config.VarOwnerPasswordCode: "",
	} {
		t.Setenv(name, value)
	}

	if err := executar(); !errors.Is(err, database.ErrPending) {
		t.Errorf("got %v, want ErrPending", err)
	}
	if n := tables(t, url); n != 0 {
		t.Errorf("the API created %d tables", n)
	}
}

func TestInDevelopmentTheAPIMigratesWhenItStarts(t *testing.T) {
	url := databasetest.URL(t)
	pool, err := openDatabase(t.Context(), config.Config{DatabaseURL: url})
	if err != nil {
		t.Fatal(err)
	}
	pool.Close()
	if tables(t, url) == 0 {
		t.Error("no table was created")
	}

	// The same database now opens in production.
	pool, err = openDatabase(t.Context(), config.Config{DatabaseURL: url, Production: true})
	if err != nil {
		t.Fatal(err)
	}
	pool.Close()
}
