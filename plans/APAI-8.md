# Plan APAI-8 — API: sessão de 30 dias

Spec: `specs/001-acesso-por-convite.md` · Quebra: T3 em `plans/APAI-1-tarefas.md` · Branch: `feat/APAI-8-sessao-30-dias`

Escrito a partir de `origin/feat/APAI-7-entrar` (addf164). Começa quando o PR #4 estiver na `main`; antes, confira se `auth.go`, `session.go` e `auth.sql` ainda batem com o que está aqui.

## Goal
Quem usa o app continua conectado, quem passa 30 dias sem usar precisa entrar de novo, e "Sair" encerra a sessão daquele aparelho.

## Success criteria
- [ ] **C9:** uma sessão usada volta a valer 30 dias, no banco e no cookie. Sem uso por 30 dias, responde 401 `sem_sessao`.
- [ ] **C9:** vale para toda rota que exige sessão, inclusive candidaturas e entrevistas (`Protect`).
- [ ] **C10:** "Sair" encerra só a sessão deste aparelho e apaga o cookie. A resposta nunca renova o cookie que está apagando.
- [ ] Sessão encerrada ou vencida nunca volta a valer, nem com pedidos no mesmo instante.
- [ ] A renovação grava no máximo uma vez por hora em cada sessão.
- [ ] O prazo de 30 dias está escrito em um só lugar no código.
- [ ] Testes escritos antes do código e passando. Textos que falam em 7 dias atualizados.

## Files to read first
- `backend/internal/auth/`: `session.go`, `cookie.go`, `access.go`, `auth.go` (`Routes`), e quem grava o cookie: `login.go`, `account.go`, `password_login.go`.
- `backend/internal/database/queries/auth.sql`, `migrations/00001_*.sql` (tabela `session`).
- Testes: `harness_test.go`, `login_test.go`, `access_test.go`, `account_test.go`; `harness_test.go` de `internal/application`.
- Desenho aprovado: `docs/visuals/APAI-1/5-banco-tecnico.mmd`.

## Regra
- **"Usar" é fazer um pedido com sessão aceita.** O portal já faz um (`GET /v1/account`) toda vez que abre.
- **Renova quando faltam 29 dias e 23 horas ou menos**, ou seja, no máximo uma vez por hora. Sem isso, cada pedido gravaria no banco. Efeito aceito: a sessão pode acabar até 1 hora antes de completar 30 dias do último uso.
- **O relógio é o do banco**, como hoje.
- **O token não muda.** Só o prazo muda.
- **Se a gravação da renovação falhar**, registre no log (sem token) e atenda o pedido: a sessão ainda vale, e o próximo uso tenta de novo.
- Sessões de 7 dias que já existem passam a 30 no próximo uso. O login do Discord segue a mesma regra até o APAI-11.

## Contrato
Nenhuma rota, campo ou código novo. `frontend/` não muda. Em `backend/api/openapi.yaml` mudam os textos de 7 dias (perto das linhas 113, 173, 216 e 1037). O campo `expira_em` passa a dizer: "30 dias depois do último uso. O prazo é renovado no máximo uma vez por hora." A descrição do esquema `sessao` diz que qualquer resposta com sessão pode renovar o cookie.

## Dados
Sem migração. Três consultas em `auth.sql`, e depois gere o código com o sqlc:

```sql
-- name: CreateSession :exec
INSERT INTO session (account_id, token_hash, user_agent, expires_at)
VALUES (@account_id, @token_hash, @user_agent, now() + make_interval(secs => @lifetime_seconds::float8));

-- FindSession: mesma consulta, com parâmetros nomeados e mais esta coluna
(session.expires_at <= now() + make_interval(secs => @renew_below_seconds::float8))::boolean AS renewal_due

-- Only a live session is extended, so one that ended never comes back.
-- name: RenewSession :execrows
UPDATE session SET expires_at = now() + make_interval(secs => @lifetime_seconds::float8)
WHERE id = @id AND expires_at > now()
  AND expires_at <= now() + make_interval(secs => @renew_below_seconds::float8);
```

O comentário "The lifetime is fixed on purpose" sai: a regra mudou com a spec 001.

## Steps
1. **Testes primeiro** (falham antes do código). Para simular o tempo, mude `expires_at` no banco, como os testes atuais fazem.
   - `TestSessionEndsSevenDaysAfterTheLoginEvenIfUsed` vira o teste dos 30 dias sem uso. Explique a troca no PR: a regra antiga foi substituída pelo C9.
   - As três portas (Discord, criar conta, entrar) dão cookie com `Max-Age` de 2592000 e 30 dias no banco. Ajuste os testes que conferem 7 dias em `login_test.go` e `account_test.go`.
   - Falta 1 dia: 200, banco de volta a 30 dias, mesmo token, cookie com os mesmos atributos (`HttpOnly`, `Lax`, `Path=/`; em https, `Secure` e `__Host-`).
   - Venceu há 1 segundo: 401, sem `Set-Cookie`, linha não renovada.
   - Renovada há menos de 1 hora: 200, prazo igual no banco, sem `Set-Cookie`.
   - Uma rota de `internal/application` também renova.
   - Pedido de outro site (403) não renova. A sessão de outro aparelho não muda.
   - Sair com renovação pendente: um só `Set-Cookie`, o que apaga; token antigo recebe 401; o outro aparelho continua.
   - 8 pedidos ao mesmo tempo com renovação pendente: todos 200 e um só `Set-Cookie` no total.
   - Sessão apagada entre a busca e a renovação: `RenewSession` devolve 0 linhas e nenhuma sessão é criada.
   - Falha ao gravar a renovação: o pedido recebe 200, sem `Set-Cookie`. Provoque com um gatilho de `UPDATE` no banco do teste, sem mudar o código de produção.
2. **Prazo em um só lugar:** `sessionLifetime = 30 * 24 * time.Hour` em `cookie.go`, com `sessionRenewInterval = time.Hour` ao lado. Os dois vão como parâmetro para as consultas. Remova o comentário "same as in the CreateSession query".
3. **Buscar separado de renovar,** em `session.go`:
   - `requireSession` continua só buscando a sessão, com `noStore` e os mesmos erros.
   - `useSession` é `requireSession` mais a renovação antes do handler. Se `renewal_due`, chama `RenewSession`; com 1 linha alterada, grava o cookie com o mesmo token.
4. **Rotas:** `Protect`, `GET /v1/account`, `GET /v1/sessions` e `DELETE /v1/sessions/{id}` usam `useSession`. `POST /v1/auth/logout` fica em `requireSession`, com um comentário curto dizendo por quê. `sameSite` continua antes de tudo.
5. **Textos:** `openapi.yaml` (acima), `backend/README.md` (perto da linha 55) e a frase da sessão no `PRODUTO.md` (linha 129): 30 dias sem usar, e quem sai do servidor do Discord continua conectado enquanto usar, até esse login sair. Não mexa em `.specs/`, ADRs nem em `docs/visuals/`.
6. **Conferência final** em `backend/`, com banco próprio em `TESTE_BANCO_URL`: `go build`, `go vet`, `golangci-lint`, `go test -race -cover ./...`, `govulncheck` e sqlc sem diferença. Liste no PR o que rodou e o que não rodou.

## Out of scope
- Conferir conta bloqueada (APAI-14) e encerrar sessões ao trocar a senha (APAI-15).
- Telas, lista de aparelhos no portal, remoção do Discord (APAI-11).
- Prazo máximo total da sessão e limite por origem no login.
- Encerrar pela lista a própria sessão continua como hoje: não apaga o cookie, que fica inútil.

## Risk
**high:** mexe em sessão. Reverter é voltar o código: não há migração. Sessões já renovadas mantêm o prazo gravado, mas o código antigo não as renova mais.

Para `@Security`:
- **Sem prazo máximo:** um cookie roubado e em uso vale até "Sair", nova senha ou bloqueio. É o que a spec pede.
- **Discord:** quem sai do servidor continua entrando enquanto usar o app, até o APAI-11. Nada está publicado.
- **Resposta atrasada:** se a pessoa sai e entra de novo enquanto um pedido antigo ainda está no ar, a resposta dele pode devolver o cookie velho. A sessão velha não volta a valer; a pessoa só entra outra vez. O limite de uma renovação por hora torna isso raro.
- **Não testado:** `Set-Cookie` renovado passando pela Vercel.
