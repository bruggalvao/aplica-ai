# ADR 0014 — Migração separada da abertura da API em produção

Status: Accepted · Date: 2026-12-29 · Jira: [APAI-45](https://projectsbgg.atlassian.net/browse/APAI-45) · Substitui em parte o [0003](0003-banco-postgres-neon.md)

## Context
- Na Vercel, a API abre várias vezes e em várias cópias.
- Migrar nessa hora atrasa a entrada, pede conexão direta e altera o banco sem ninguém acompanhar.
- O repositório é público. Uma publicação por PR ganharia servidor e acesso ao banco `dev`.

## Options
| Option | Pros | Cons |
|---|---|---|
| Migrar ao abrir | Nenhum passo a mais | Altera dado sem controle |
| Migrar na montagem da Vercel | Automático | A montagem ganha acesso total ao banco |
| Comando separado | Cópia antes, conexão certa, alguém olhando | Um passo a mais |

## Decision
Comando `backend/cmd/migrar`, pela conexão direta, em `dev` antes de `production`. A API publicada só confere. PR não gera publicação: só a `main` publica, e só em DEV. PROD sai à mão, de uma tag, com o OK do usuário.

## Consequences
- Do ADR 0003 mudam dois pontos: a API publicada não aplica mais migrações ao iniciar, e não há publicação de teste por PR com ramificação própria no Neon. O resto continua valendo.
- Publicar exige ordem, e a API não abre com migração pendente.
- Em DEV, uma PR com migração precisa migrar `dev` antes do merge, ou DEV fica fora do ar até alguém migrar.
- Toda migração precisa funcionar com a versão anterior do app.
- A conferência não usa trava de sessão e funciona com `-pooler`. Ela também não cria a tabela de controle do goose: `HasPending` e `Status` criam essa tabela quando ela falta, então a API olha antes se ela existe.
- Em desenvolvimento, a API continua migrando ao abrir.
- O roteiro fica em [docs/publicar.md](../docs/publicar.md).
