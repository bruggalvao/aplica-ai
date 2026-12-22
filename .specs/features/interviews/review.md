verified_sha: b7e2c821cd2804ebe5eb3a8dd078571b741e36b5
fix_pass_sha: 3c2a47f8aee4992333ad4b51140be21eafb56ade

# Review: interviews (#33)

Verdict: **does not fully pass.** Scheduling, the application list, idempotent create, rescheduling, cancelling and undo, isolation between accounts, logs and docs do what the card, the plan and the quoted answers ask. One bound is broken: `GET /v1/interviews` accepts a period of hundreds of years when `ate - de` overflows `time.Duration`. That breaks criterion 13 ("o período passa de 366 dias → 400") and the read bound that criterion 14 and Q4 ("até 366 dias") depend on.

Scope: commits 3bba346..b7e2c82 after 205e071, with a clean working tree. `go test ./...` passes against PostgreSQL from `docker compose up -d --wait database`. No screen: the plan says "None - the request came with no screen to match", and `captures/` does not exist, so there are no capture tables. The probes ran as a `go test -overlay` file kept in `C:\Users\Tarkuss\AppData\Local\Temp\claude\s\031945683367\scratchpad\review-interviews\probe_test.go`, with the throwaway databases the harness creates. The `fastapply` database was not touched.

## Findings

1. **A period over 366 days passes when `ate - de` overflows (criterion 13, Q4, and the bound in criterion 14).** `backend/internal/interview/period.go:26` computes `time.Duration(until-since) * time.Millisecond`. The multiplication in nanoseconds wraps around int64, so a length of 18,446,744,073,710 ms (about 584 years) becomes about 0.45 ms and passes both checks.
   - Probe `TestProbePeriodLongerThan366Days`: one account with interviews on 2001-01-10 and 2026-12-10.
   - `GET /v1/interviews?de=946778400000&ate=19393522473710` → `200`, `total: 2`. The response lists both interviews, 25 years apart.
   - Control `?de=946778400000&ate=978487200000` (367 days) → `400 dados_invalidos`, `campos: [ate]`.
   - The count then reads the account's whole index range. The 10,000-interview read bound no longer holds for this input.
2. **(low) An integer `de`/`ate` outside PostgreSQL's range gives 500, not 400.** Probe `TestProbeHugeInstants`:
   - `?de=9000000000000000000&ate=9000000000003600000` → `500 erro_interno`.
   - `?de=-9000000000000000&ate=-8999999996400000` → `500 erro_interno`.
   - The log shows `"erro":"ERROR: timestamp out of range (SQLSTATE 22008)"`. Criterion 13 only names a missing or non-integer value, so this is a wrong status and not a broken criterion. The same probe found nothing personal in the logs (see Notes).

## Notes

- Criterion 9, Must never "Título ou horário nos logs": in probe 2 the logs held only method, route pattern, status, duration and the PostgreSQL message, with no instant, title, time zone or key.
- Must never "uma entrevista sumir": there is no delete route. `ON DELETE CASCADE` from `application` and `account` would remove interviews, but no route deletes an application today.
- Must never "outra conta": every query filters by `account_id`, and the composite FK `(application_id, account_id)` makes a cross-account link impossible in the database.
- Must never "tela antiga desfaz": `change` locks the row (`FOR UPDATE`), then compares `atualizadaEm`, then applies the change. `NextUpdate` always moves the version forward by at least 1 ms.
- Must never "candidatura e histórico": `internal/interview` writes only to `interview` (criterion 20).
- Q5 "Igual às candidaturas": applications refuse a reused key by comparing the stored row, and interviews compare the hash of the original request. The plan approves this difference (break-the-plan item 2), so it keeps a retry after a reschedule returning 200.
- Q8 "Vale o instante": `inicio` is stored as `timestamptz` and returned as the same instant. `fuso` is only a label.
- Count and page run as two statements outside one transaction, so `total` can disagree with `dados` during concurrent writes. This is minor.
- A concurrent application delete between `OwnsApplication` and the insert would give a 500 (FK violation), not a 422. No route deletes an application, so this cannot happen today.
- `request.Line` now also checks `utf8.ValidString` for application names. `encoding/json` already replaces invalid UTF-8, so #6 behaves the same (criterion 24).
- `inicio` and `minutos` refuse JSON numbers written with an exponent or a decimal point, such as `1.7e12` and `30.0`. This matches "inteiro" in criteria 4 and 5.
- The tests of #5 and #6 are unchanged (`git diff 205e071..HEAD -- '*_test.go'` touches only the interview tests and the new EXPLAIN test).
- `explain.md` holds plans for a month and a year, with index-only counts and `Heap Fetches: 0`.
- Docs (criterion 23): `backend/README.md`, `README.md` and `PRODUTO.md` say that the API stores interviews and that the portal still shows sample data. `openapi.yaml` describes `fuso` as an IANA name and `inicio` in milliseconds.
