# ADR 0003 — Banco PostgreSQL no Neon

Status: Accepted, substituído em parte pelo [0014](0014-migracao-separada-da-abertura.md) · Date: 2026-12-22 · Jira: TODO (projeto ainda sem chave)

## Context
- A API usa PostgreSQL 18, com sqlc para as consultas e goose para as migrações.
- São até 10 pessoas, custo R$ 0. Vagas sem marcação nem nota saem em 30 dias.
- [Neon grátis](https://neon.com/docs/introduction/plans): 1 GB, 100 CU-horas por mês, 5 GB de saída, suspende após 5 min parado, 6 h de histórico.

## Options
| Option | Pros | Cons |
|---|---|---|
| Neon | Volta sozinho após a pausa, PostgreSQL 18, sem cartão | Só 6 h para voltar atrás |
| Supabase | Painel completo | O plano grátis pausa após 1 semana sem uso |
| Postgres do Render | Junto do robô | O banco grátis expira em 30 dias |

## Decision
Usar o Neon, mantendo sqlc e goose. Só a API acessa o banco: o robô entrega os resultados a ela.

## Consequences
- As migrações usam a [conexão direta](https://neon.com/docs/connect/connection-pooling), não a compartilhada (`-pooler`), porque o goose usa uma trava de sessão.
- A API aplica migrações ao iniciar. Por isso, versões de teste (preview) nunca usam o banco de produção: usam uma ramificação própria no Neon.
- O relógio de hora em hora acorda o banco cerca de 24 vezes por dia. Estimativa: 15 das 100 CU-horas do mês.
- Um erro percebido depois de 6 horas não tem volta automática. Migração que apaga dados exige cópia antes.
