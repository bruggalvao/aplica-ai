package queries

import (
	"fmt"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
)

// 20,000 jobs: one person received 10,000 of them, and 30 others 1,000 each.
const manyJobs = `
WITH person AS (
    INSERT INTO account (email, password_hash)
    SELECT n || '@exemplo.com', 'hash' FROM generate_series(0, 30) n
    RETURNING id, split_part(email, '@', 1)::integer AS n
), stored AS (
    INSERT INTO job (external_id, source, title, company, url, description)
    SELECT i::text, 'Gupy', 'Dev ' || i, 'Acme', 'https://exemplo.com/' || i, repeat('texto ', 50) FROM generate_series(1, 20000) i
    RETURNING id, external_id::integer AS i
)
INSERT INTO account_job (account_id, job_id, found_at, seen_at, favorite, rating, discarded_at)
SELECT person.id, stored.id, now() - i * interval '1 minute', CASE WHEN i % 3 > 0 THEN now() END, i % 10 = 2,
    CASE WHEN i % 10 = 1 THEN 7 END, CASE WHEN i % 5 = 0 THEN now() END
FROM person JOIN stored ON stored.i <= CASE WHEN person.n = 0 THEN 10000 ELSE 1000 END`

// Each person applied to one in every 20 jobs, spread over the list.
const manyAppliedJobs = `
INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at, job_id, job_url)
SELECT a.account_id, 'vaga: ' || job.id, job.company, job.title, job.source, '', now(), now(), job.id, job.url
FROM account_job a JOIN job ON job.id = a.job_id WHERE job.external_id::integer % 20 = 3`

func TestJobListAndCountUseIndexesWithManyJobs(t *testing.T) {
	ctx, pool := t.Context(), databasetest.New(t)
	// Autovacuum does the same in a running database.
	for _, statement := range []string{manyJobs, manyAppliedJobs, "VACUUM ANALYZE"} {
		if _, err := pool.Exec(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	var person, middle string
	err := pool.QueryRow(ctx, `SELECT account_id, job_id FROM account_job JOIN account ON account.id = account_id
		WHERE email = '0@exemplo.com' ORDER BY found_at DESC OFFSET 5000 LIMIT 1`).Scan(&person, &middle)
	if err != nil {
		t.Fatal(err)
	}
	conn, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	for name, query := range map[string]string{"list": listJobs, "count": countJobs} {
		if _, err := conn.Exec(ctx, "PREPARE "+name+" AS "+query); err != nil {
			t.Fatal(err)
		}
	}

	var calls []string
	for _, filter := range []string{"novas", "todas", "favoritas", "com_nota"} {
		calls = append(calls,
			fmt.Sprintf("list('%s', 'infinity', 'ffffffff-ffff-ffff-ffff-ffffffffffff', '%s', 51)", person, filter),
			fmt.Sprintf("list('%s', now() - interval '5000 minutes', '%s', '%s', 51)", person, middle, filter),
			fmt.Sprintf("count('%s', '%s')", person, filter),
		)
	}
	// PostgreSQL plans a prepared query with its values at first, and may stop looking at them later.
	for _, mode := range []string{"force_custom_plan", "force_generic_plan"} {
		if _, err := conn.Exec(ctx, "SET plan_cache_mode = "+mode); err != nil {
			t.Fatal(err)
		}
		for _, call := range calls {
			rows, err := conn.Query(ctx, "EXPLAIN (ANALYZE, BUFFERS) EXECUTE "+call, pgx.QueryExecModeSimpleProtocol)
			if err != nil {
				t.Fatal(err)
			}
			lines, err := pgx.CollectRows(rows, pgx.RowTo[string])
			if err != nil {
				t.Fatal(err)
			}
			plan := strings.Join(lines, "\n")
			t.Logf("%s: %s\n%s", mode, call, plan)
			if strings.Contains(plan, "Seq Scan") || !strings.Contains(plan, "Index") {
				t.Error("the query reads a whole table")
			}
			// The list must come in order from its index, and start where it stopped instead of reading again what was seen.
			if strings.HasPrefix(call, "list") && (strings.Contains(plan, "Sort") || !strings.Contains(plan, "ROW(found_at, job_id) <")) {
				t.Error("the list does not follow its index")
			}
		}
	}
}
