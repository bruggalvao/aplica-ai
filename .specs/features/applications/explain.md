# Plano das consultas com 10.000 candidaturas (#6)

Medido em 2026-12-14 no PostgreSQL 18, com 40.000 candidaturas e 120.000 etapas: 10.000 de uma conta e 30.000 de outras 30.

Com esses dados, e depois de um `VACUUM ANALYZE`, nenhuma consulta lê uma tabela inteira.

**Quando a contagem lê a tabela inteira:** se a conta tem quase todas as candidaturas do banco, ou antes do primeiro `VACUUM`, que o PostgreSQL roda sozinho. Nesses casos, ler tudo custa menos do que usar o índice: a contagem levou no máximo 2,5 ms. A página usou índice em todos os casos medidos.

Os dois planos que o PostgreSQL pode usar foram conferidos: olhando os valores do filtro e sem olhar. A tabela mostra o tempo do mais lento.

| Filtro | Página de 100 | Contagem |
| --- | --- | --- |
| Nenhum | 0,8 ms | 1,8 ms |
| Com arquivadas | 0,7 ms | 3,3 ms |
| Plataforma | 0,9 ms | 4,1 ms |
| Busca | 2,5 ms | 1,5 ms |
| Etapa | 1,1 ms | 12,9 ms |
| Busca, etapa e plataforma | 2,2 ms | 1,8 ms |

Para repetir, em `backend/`: `go test -v -run Indexes ./internal/database/queries`. O teste falha se, com esses dados, uma das consultas voltar a ler uma tabela inteira.

## Página sem filtro

```text
Limit  (cost=0.41..3213.54 rows=100 width=119) (actual time=0.067..0.731 rows=100.00 loops=1)
  Buffers: shared hit=1205
  ->  Index Scan using application_newest_first on application  (cost=0.41..322984.22 rows=10052 width=119) (actual time=0.066..0.715 rows=100.00 loops=1)
        Index Cond: (account_id = '01a27686-db40-743a-b740-4ae58d0c76c2'::uuid)
        Filter: (NOT archived)
        Index Searches: 1
        Buffers: shared hit=1205
        SubPlan 1
          ->  Index Scan using application_stage_pkey on application_stage s  (cost=0.42..15.98 rows=3 width=12) (actual time=0.002..0.003 rows=3.00 loops=100)
                Index Cond: (application_id = application.id)
                Index Searches: 100
                Buffers: shared hit=600
        SubPlan 2
          ->  Index Scan using application_stage_pkey on application_stage s_1  (cost=0.42..15.98 rows=3 width=12) (actual time=0.002..0.002 rows=3.00 loops=100)
                Index Cond: (application_id = application.id)
                Index Searches: 100
                Buffers: shared hit=600
Planning Time: 1.343 ms
Execution Time: 0.826 ms
```

## Contagem sem filtro

```text
Aggregate  (cost=541.45..541.46 rows=1 width=8) (actual time=1.712..1.713 rows=1.00 loops=1)
  Buffers: shared hit=86
  ->  Index Only Scan using application_newest_first on application  (cost=0.41..516.32 rows=10052 width=0) (actual time=0.029..1.209 rows=10000.00 loops=1)
        Index Cond: (account_id = '01a27686-db40-743a-b740-4ae58d0c76c2'::uuid)
        Filter: (NOT archived)
        Heap Fetches: 0
        Index Searches: 1
        Buffers: shared hit=86
Planning Time: 0.308 ms
Execution Time: 1.754 ms
```

## Contagem com todos os filtros

```text
Aggregate  (cost=58117.44..58117.45 rows=1 width=8) (actual time=1.671..1.672 rows=1.00 loops=1)
  Buffers: shared hit=2563
  ->  Index Scan using application_account_id_idempotency_key_key on application  (cost=0.41..58117.40 rows=17 width=0) (actual time=1.521..1.665 rows=111.00 loops=1)
        Index Cond: (account_id = '01a27686-db40-743a-b740-4ae58d0c76c2'::uuid)
        Filter: ((NOT archived) AND (platform = 'Gupy'::text) AND (strpos(search_text, 'company 99'::text) > 0) AND ('tecnica'::text = (SubPlan 1)))
        Rows Removed by Filter: 9889
        Index Searches: 1
        Buffers: shared hit=2563
        SubPlan 1
          ->  Limit  (cost=0.42..5.61 rows=1 width=12) (actual time=0.001..0.001 rows=1.00 loops=111)
                Buffers: shared hit=444
                ->  Index Scan Backward using application_stage_pkey on application_stage s  (cost=0.42..15.98 rows=3 width=12) (actual time=0.001..0.001 rows=1.00 loops=111)
                      Index Cond: (application_id = application.id)
                      Index Searches: 111
                      Buffers: shared hit=444
Planning Time: 0.135 ms
Execution Time: 1.720 ms
```
