package database_test

import (
	"strings"
	"testing"

	"github.com/lucasmarujo/FastApply/backend/internal/database"
	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
)

func TestTwoCopiesStartingTogetherApplyEachMigrationOnce(t *testing.T) {
	url := databasetest.URL(t)
	errs := make(chan error, 2)
	for range 2 {
		go func() {
			pool, err := database.Open(t.Context(), url)
			if err == nil {
				pool.Close()
			}
			errs <- err
		}()
	}
	for range 2 {
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
	}

	pool, err := database.Open(t.Context(), url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var repeated int
	err = pool.QueryRow(t.Context(), `SELECT count(*) - count(DISTINCT version_id) FROM goose_db_version`).Scan(&repeated)
	if err != nil {
		t.Fatal(err)
	}
	if repeated != 0 {
		t.Fatalf("%d migrations applied more than once", repeated)
	}
}

func TestConnectionErrorHidesTheAddress(t *testing.T) {
	for name, url := range map[string]string{
		"unreachable": "postgres://secret-user:secret-password@127.0.0.1:1/secret-name",
		"malformed":   "postgres://secret-user:secret-password@[secret-name",
	} {
		t.Run(name, func(t *testing.T) {
			pool, err := database.Open(t.Context(), url)
			if err == nil {
				pool.Close()
				t.Fatal("expected an error")
			}
			if strings.Contains(err.Error(), "secret") || strings.Contains(err.Error(), "127.0.0.1") {
				t.Errorf("the error shows the address: %v", err)
			}
		})
	}
}
