// Package databasetest gives each test its own empty, real PostgreSQL database.
package databasetest

import (
	"context"
	"crypto/rand"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/database"
)

const (
	envURL     = "TESTE_BANCO_URL"
	defaultURL = "postgres://fastapply:fastapply@127.0.0.1:5433/fastapply"
)

// URL creates a database that is dropped when the test ends.
func URL(t *testing.T) string {
	t.Helper()
	base := os.Getenv(envURL)
	if base == "" {
		base = defaultURL
	}
	address, err := url.Parse(base)
	if err != nil {
		t.Fatalf("%s is not a valid URL", envURL)
	}
	name := "test_" + strings.ToLower(rand.Text())
	exec(t, base, "CREATE DATABASE "+name)
	t.Cleanup(func() { exec(t, base, "DROP DATABASE "+name+" WITH (FORCE)") })
	address.Path = "/" + name
	return address.String()
}

// New returns a connection pool to a migrated database.
func New(t *testing.T) *pgxpool.Pool {
	t.Helper()
	pool, err := database.Open(t.Context(), URL(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func exec(t *testing.T, address, statement string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, address)
	if err != nil {
		t.Fatalf("the tests need PostgreSQL: run `docker compose up -d --wait database` in the repository root or set %s", envURL)
	}
	defer func() { _ = conn.Close(ctx) }()
	if _, err := conn.Exec(ctx, statement); err != nil {
		t.Fatal(err)
	}
}
