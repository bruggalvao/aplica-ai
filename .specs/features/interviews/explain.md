# Plano da consulta de entrevistas por período (#33)

Medido em 2026-12-16 no PostgreSQL 18, com 40.000 entrevistas: 10.000 de uma conta, uma a cada 6 horas no passado, e 1.000 de cada uma de outras 30 contas.

A consulta lê só o período pedido, e não todas as entrevistas anteriores da conta. O índice `interview_by_start (account_id, starts_at, id)` é lido a partir de 480 minutos antes do começo do período, a maior duração aceita, para pegar quem começou antes e ainda está acontecendo. A contagem lê só o índice, sem abrir a tabela.

| Período | Página de 100 | Contagem | Linhas lidas a mais |
| --- | --- | --- | --- |
| Um mês (108 entrevistas) | 0,1 ms | 0,1 ms | 13 |
| Um ano (1.318 entrevistas) | 0,1 ms | 0,3 ms | 147 |

As linhas lidas a mais são as canceladas e as que terminaram antes do período começar. Os dois planos que o PostgreSQL pode usar foram conferidos: olhando os valores do filtro e sem olhar.

Para repetir, em `backend/`: `go test -v -run PeriodReads ./internal/database/queries`. O teste falha se a consulta ler a tabela inteira, ou se algum passo ler mais de 1,2 vez as entrevistas que cabem no período.

## Página de um mês

```text
Limit  (cost=0.41..364.81 rows=100 width=66) (actual time=0.035..0.065 rows=100.00 loops=1)
  Buffers: shared hit=7
  ->  Index Scan using interview_by_start on interview  (cost=0.41..1031.65 rows=283 width=66) (actual time=0.034..0.058 rows=100.00 loops=1)
        Index Cond: ((account_id = '01a280bc-3942-705d-84db-4556c0b5c6aa'::uuid) AND (starts_at < '2026-12-01 00:00:00+00'::timestamp with time zone) AND (starts_at > '2026-10-31 16:00:00+00'::timestamp with time zone))
        Filter: ((NOT cancelled) AND ((starts_at + ((minutes)::double precision * '00:01:00'::interval)) > '2026-11-01 00:00:00+00'::timestamp with time zone))
        Rows Removed by Filter: 13
        Index Searches: 1
        Buffers: shared hit=7
Planning Time: 0.215 ms
Execution Time: 0.113 ms
```

## Contagem de um mês

```text
Aggregate  (cost=87.74..87.75 rows=1 width=8) (actual time=0.071..0.071 rows=1.00 loops=1)
  Buffers: shared hit=6
  ->  Index Only Scan using interview_by_start on interview  (cost=0.41..87.03 rows=283 width=0) (actual time=0.046..0.064 rows=108.00 loops=1)
        Index Cond: ((account_id = '01a280bc-3942-705d-84db-4556c0b5c6aa'::uuid) AND (starts_at < '2026-12-01 00:00:00+00'::timestamp with time zone) AND (starts_at > '2026-10-31 16:00:00+00'::timestamp with time zone))
        Filter: ((NOT cancelled) AND ((starts_at + ((minutes)::double precision * '00:01:00'::interval)) > '2026-11-01 00:00:00+00'::timestamp with time zone))
        Rows Removed by Filter: 13
        Heap Fetches: 0
        Index Searches: 1
        Buffers: shared hit=6
Planning Time: 0.116 ms
Execution Time: 0.109 ms
```

## Contagem de um ano

```text
Aggregate  (cost=718.82..718.83 rows=1 width=8) (actual time=0.251..0.252 rows=1.00 loops=1)
  Buffers: shared hit=26
  ->  Index Only Scan using interview_by_start on interview  (cost=0.41..712.90 rows=2368 width=0) (actual time=0.019..0.204 rows=1318.00 loops=1)
        Index Cond: ((account_id = '01a280bc-3942-705d-84db-4556c0b5c6aa'::uuid) AND (starts_at < '2026-12-01 00:00:00+00'::timestamp with time zone) AND (starts_at > '2025-11-29 16:00:00+00'::timestamp with time zone))
        Filter: ((NOT cancelled) AND ((starts_at + ((minutes)::double precision * '00:01:00'::interval)) > '2025-11-30 00:00:00+00'::timestamp with time zone))
        Rows Removed by Filter: 147
        Heap Fetches: 0
        Index Searches: 1
        Buffers: shared hit=26
Planning:
  Buffers: shared hit=6
Planning Time: 0.153 ms
Execution Time: 0.282 ms
```
