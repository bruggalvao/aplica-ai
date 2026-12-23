package queries

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
)

// One account has 10,000 interviews, one every 6 hours until periodEnd, and 30 others have 1,000 each.
const manyInterviews = `
WITH owner AS (
    INSERT INTO account (email, password_hash)
    SELECT n || '@exemplo.com', 'hash' FROM generate_series(0, 30) n
    RETURNING id, split_part(email, '@', 1)::integer AS n
), applied AS (
    INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at)
    SELECT id, 'k', 'Company', 'Dev', 'Gupy', 'company dev', now(), now() FROM owner
    RETURNING id, account_id
)
INSERT INTO interview (account_id, application_id, idempotency_key, request_hash, title, starts_at, minutes, time_zone, cancelled, updated_at)
SELECT applied.account_id, applied.id, i::text, '', 'Conversa', $1::timestamptz - i * interval '6 hours', 30 + i % 450, 'UTC', i % 10 = 0, now()
FROM applied JOIN owner ON owner.id = applied.account_id
CROSS JOIN LATERAL generate_series(1, CASE WHEN owner.n = 0 THEN 10000 ELSE 1000 END) i`

// rowsRead finds what each scan node returned, as rows times loops.
var rowsRead = regexp.MustCompile(`(Scan|Recheck).*actual time=[\d.]+\.\.[\d.]+ rows=([\d.]+) loops=(\d+)|Rows Removed by Filter: (\d+)`)

func TestPeriodReadsOnlyThePeriodWithManyInterviews(t *testing.T) {
	ctx, pool := t.Context(), databasetest.New(t)
	periodEnd := time.Date(2026, time.December, 1, 0, 0, 0, 0, time.UTC)
	if _, err := pool.Exec(ctx, manyInterviews, periodEnd); err != nil {
		t.Fatal(err)
	}
	// Autovacuum does the same in a running database.
	if _, err := pool.Exec(ctx, "VACUUM ANALYZE"); err != nil {
		t.Fatal(err)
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
	for name, query := range map[string]string{"list": listInterviewsInPeriod, "count": countInterviewsInPeriod} {
		if _, err := conn.Exec(ctx, "PREPARE "+name+" AS "+query); err != nil {
			t.Fatal(err)
		}
	}

	// A month holds about 120 of the owner's interviews; a year about 1,460.
	periods := map[string]time.Duration{"month": 30 * 24 * time.Hour, "year": 366 * 24 * time.Hour}
	// PostgreSQL plans a prepared query with its values at first, and may stop looking at them later.
	for _, mode := range []string{"force_custom_plan", "force_generic_plan"} {
		if _, err := conn.Exec(ctx, "SET plan_cache_mode = "+mode); err != nil {
			t.Fatal(err)
		}
		for name, length := range periods {
			since := periodEnd.Add(-length)
			most := 1.2 * float64(length/(6*time.Hour))
			for _, cancelled := range []bool{false, true} {
				values := fmt.Sprintf("'%s', '%s', '%s', '%s', %t",
					owner, periodEnd.Format(time.RFC3339), since.Add(-480*time.Minute).Format(time.RFC3339), since.Format(time.RFC3339), cancelled)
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
					t.Logf("%s, %s, cancelled %t: %s\n%s", mode, name, cancelled, call[:strings.Index(call, "(")], plan)
					if strings.Contains(plan, "Seq Scan") || !strings.Contains(plan, "Index") {
						t.Error("the query reads a whole table")
					}
					for _, match := range rowsRead.FindAllStringSubmatch(plan, -1) {
						read := 0.0
						if match[4] != "" {
							read, _ = strconv.ParseFloat(match[4], 64)
						} else {
							perLoop, _ := strconv.ParseFloat(match[2], 64)
							loops, _ := strconv.ParseFloat(match[3], 64)
							read = perLoop * loops
						}
						if read > most {
							t.Errorf("a step read %.0f rows for a %s, more than %.0f: %s", read, name, most, match[0])
						}
					}
				}
			}
		}
	}
}
