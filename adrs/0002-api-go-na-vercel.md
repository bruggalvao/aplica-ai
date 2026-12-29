# ADR 0002 — API em Go, na Vercel

Status: Accepted, substituído em parte pelo [0013](0013-portal-e-api-no-mesmo-projeto.md) · Date: 2026-12-22 · Jira: TODO (projeto ainda sem chave)

## Context
- A API em Go já existe, com testes, contrato OpenAPI, sqlc e goose.
- Portal e API precisam ter o mesmo endereço `https`, por causa do cookie de login. O portal já repassa `/v1` para a API.
- O suporte a Go na Vercel está em [beta](https://vercel.com/docs/functions/runtimes/go) e exige escutar em `PORT`. Ainda não testamos.
- No Hobby, cada pedido dura no máximo [300 segundos](https://vercel.com/docs/functions/configuring-functions/duration).

## Options
| Option | Pros | Cons |
|---|---|---|
| Go na Vercel | Aproveita o código, responde sem espera longa | Suporte em beta |
| Go no Render grátis | Servidor comum, sem adaptação | Dorme após 15 min e leva cerca de 1 min para acordar; bloqueia o envio de e-mail do [ADR 0007](0007-email-gmail-smtp.md) |
| Reescrever em Node na Vercel | Suporte estável | Joga fora código testado |

## Decision
Manter a API em Go, em um projeto da Vercel separado do portal, com o portal repassando `/v1`.

## Consequences
- **Antes de qualquer publicação:** trocar o destino em `frontend/vercel.json`. Hoje ele manda `/v1` para o servidor antigo na Railway, e os logins iriam para lá.
- A API passa a aceitar `PORT` e a contar tentativas de login no banco. Hoje a contagem fica na memória, que não é compartilhada entre as cópias da função.
- Conferir na Vercel o valor de `API_PROXIES` e se dá para chamar a API sem passar pelo portal. Disso depende o limite de tentativas por IP.
- A primeira tarefa de publicação é um teste pequeno de Go na Vercel. Se falhar, um novo ADR escolhe o plano B, e o envio de e-mail muda junto.
