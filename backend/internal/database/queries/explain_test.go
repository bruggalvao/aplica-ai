package queries

import (
	"fmt"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
)

// One account has 10,000 applications, and 30 others share 30,000.
const manyApplications = `
WITH owner AS (
    INSERT INTO account (email, password_hash)
    SELECT n || '@exemplo.com', 'hash' FROM generate_series(0, 30) n
    RETURNING id, split_part(email, '@', 1)::integer AS n
), sent AS (
    INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at)
    SELECT owner.id, i::text, 'Company ' || i, 'Dev', 'Gupy', 'company ' || i || ' dev', now() - i * interval '1 minute', now()
    FROM owner CROSS JOIN LATERAL generate_series(1, CASE WHEN owner.n = 0 THEN 10000 ELSE 1000 END) i
    RETURNING id, sent_at
)
INSERT INTO application_stage (application_id, position, stage, entered_at)
SELECT sent.id, position, (ARRAY['enviada', 'triagem', 'tecnica'])[position], sent.sent_at + position * interval '1 hour'
FROM sent CROSS JOIN generate_series(1, 3) position`

// Every application came from a job that reached the person, so the list also looks for the rating of each one.
const manyApplicationJobs = `
WITH stored AS (
    INSERT INTO job (external_id, source, title, company, url)
    SELECT i::text, 'Gupy', 'Dev', 'Company ' || i, 'https://exemplo.com/' || i FROM generate_series(1, 10000) i
    RETURNING id, external_id, url
), linked AS (
    UPDATE application SET job_id = stored.id, job_url = stored.url FROM stored WHERE stored.external_id = idempotency_key
    RETURNING account_id, job_id
)
INSERT INTO account_job (account_id, job_id, rating) SELECT account_id, job_id, 7 FROM linked`

func TestListAndCountUseIndexesWithManyApplications(t *testing.T) {
	ctx, pool := t.Context(), databasetest.New(t)
	// Autovacuum does the same in a running database.
	for _, statement := range []string{manyApplications, manyApplicationJobs, "VACUUM ANALYZE"} {
		if _, err := pool.Exec(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	var owner string
	if err := pool.QueryRow(ctx, "SELECT id FROM account WHERE email = '0@exemplo.com'").Scan(&owner); err != nil {
		t.Fatal(err)
	}
	conn, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	for name, query := range map[string]string{"list": listApplications, "count": countApplications} {
		if _, err := conn.Exec(ctx, "PREPARE "+name+" AS "+query); err != nil {
			t.Fatal(err)
		}
	}

	filters := []struct {
		name string
		CountApplicationsParams
	}{
		{"no filter", CountApplicationsParams{}},
		{"with archived", CountApplicationsParams{IncludeArchived: true}},
		{"platform", CountApplicationsParams{Platform: "Gupy"}},
		{"search", CountApplicationsParams{Search: "company 99"}},
		{"stage", CountApplicationsParams{Stage: "tecnica"}},
		{"all filters", CountApplicationsParams{Platform: "Gupy", Search: "company 99", Stage: "tecnica"}},
	}
	// PostgreSQL plans a prepared query with its values at first, and may stop looking at them later.
	for _, mode := range []string{"force_custom_plan", "force_generic_plan"} {
		if _, err := conn.Exec(ctx, "SET plan_cache_mode = "+mode); err != nil {
			t.Fatal(err)
		}
		for _, filter := range filters {
			values := fmt.Sprintf("'%s', %t, '%s', '%s', '%s'", owner, filter.IncludeArchived, filter.Platform, filter.Search, filter.Stage)
			for _, call := range []string{"list(" + values + ", 0, 100)", "count(" + values + ")"} {
				rows, err := conn.Query(ctx, "EXPLAIN (ANALYZE, BUFFERS) EXECUTE "+call, pgx.QueryExecModeSimpleProtocol)
				if err != nil {
					t.Fatal(err)
				}
				lines, err := pgx.CollectRows(rows, pgx.RowTo[string])
				if err != nil {
					t.Fatal(err)
				}
				plan := strings.Join(lines, "\n")
				t.Logf("%s, %s: %s\n%s", mode, filter.name, call, plan)
				if strings.Contains(plan, "Seq Scan") || !strings.Contains(plan, "Index") {
					t.Error("the query reads a whole table")
				}
			}
		}
	}
}
