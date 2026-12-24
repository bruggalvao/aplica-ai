# Plan APAI-15 — Nova senha, API

Spec: `specs/001-acesso-por-convite.md` com a emenda `specs/001-emenda-sem-email.md` (C6, C13, C14, C22) · Tarefas: `plans/APAI-1-tarefas.md` (T10) · ADR: 0010 · Jira: [APAI-15](https://projectsbgg.atlassian.net/browse/APAI-15) · Branch: `feat/APAI-15-nova-senha-api` · Base: `origin/main` **depois do merge da APAI-14** · `risk:high`

## Goal

O dono gera um link de nova senha para um convidado, e a pessoa cria outra senha com ele. O dono que esqueceu a própria senha usa um código de emergência guardado no servidor. O app não envia e-mail.

## Success criteria

- [ ] **C13:** o dono gera um link que vale 1 hora e uma vez só. Gerar outro mata o anterior.
- [ ] **C14:** trocar a senha encerra todas as sessões da conta e mata o link dela.
- [ ] **C6:** senha com menos de 8 caracteres é recusada, e o link continua valendo.
- [ ] Pessoa bloqueada não recebe link, e bloquear apaga o que existia. Desbloquear não o revive.
- [ ] **C22:** com o código de emergência na configuração, o dono cria uma senha nova. Cada código funciona uma vez. Sem ele, esse caminho não existe.
- [ ] Nenhum link, código, senha ou e-mail aparece no log.
- [ ] Os documentos dizem que a v1 não envia e-mail.

## Files to read first

- `backend/internal/auth/`: `account.go`, `invite.go`, `block.go`, `password_login.go`, `attempts.go`, `auth.go`, `access.go` e testes (`harness_test.go`, `export_test.go`)
- `backend/internal/database/queries/auth.sql`, `backend/internal/config/config.go`, `backend/internal/app/app.go`, `backend/internal/problem/problem.go`, `backend/api/openapi.yaml`
- `adrs/0010-v1-sem-email.md`, `specs/001-emenda-sem-email.md`, `backend/README.md` (Primeiro acesso)

## Decisões

1. **Só duas rotas:** gerar o link (dono) e trocar a senha (pública). Não há rota para pedir link nem para conferir se ele vale.
2. **Migração `00007`,** só acrescenta. Se a main já tiver uma 00007, use o próximo número.
   - `password_reset(account_id uuid PRIMARY KEY REFERENCES account ON DELETE CASCADE, token_hash bytea NOT NULL UNIQUE, expires_at timestamptz NOT NULL)`: um link por conta, como no convite.
   - `account.emergency_code_used bytea`, vazia: guarda o hash do último código de emergência usado.
   - O `Down` desfaz as duas.
3. **Link:** `<PORTAL_URL>/#nova-senha/<código>`, com 32 bytes aleatórios. O banco guarda só o hash. O código chega à API no corpo do pedido, nunca no endereço.
4. **Gerar o link** é uma transação: trava a linha da conta com `FOR UPDATE` → recusa o dono e quem está bloqueado → insere ou substitui. O log diz qual conta gerou para qual, só com os ids.
5. **Bloquear apaga o link.** Na transação da APAI-14, depois do `UPDATE account`, entra `DELETE FROM password_reset WHERE account_id = @id`. A trava na linha da conta resolve as duas ordens: o link sai junto ou nem é criado.
6. **Trocar a senha:** código vivo? → regra da senha → cálculo do hash na fila que já existe → transação, nesta ordem:
   1. `lockEmail`, como no login;
   2. `UPDATE account SET password_hash ... WHERE id = @id AND blocked_at IS NULL`;
   3. `DELETE FROM password_reset WHERE account_id = @id AND token_hash = @hash AND expires_at > now()`;
   4. apaga todas as sessões e os erros de login da conta.

   Zero linhas em 2 ou 3: desfaz tudo e responde 410. Não abre sessão nem manda cookie: a pessoa entra com a senha nova.
7. **Login no meio da troca:** o `LockLoginAccount` passa a devolver também `password_hash`. Se mudou desde a conferência, o login responde o 401 comum e o erro continua contado. Sem isso, a senha velha poderia abrir uma sessão logo depois da troca.
8. **Código de emergência (C22):** variável nova `DONO_CODIGO_SENHA`, vazia por padrão.
   - **Mesma rota e mesma tela** do link comum: `<PORTAL_URL>/#nova-senha/<DONO_CODIGO_SENHA>`.
   - A API guarda só o hash em memória e compara em tempo constante, como já faz com `DONO_CODIGO`. Se bater, a conta é a do dono. Se ainda não há dono, 410.
   - **Uma vez só, em um comando:** o passo 2 vira `UPDATE account SET password_hash = ..., emergency_code_used = @hash WHERE owner AND emergency_code_used IS DISTINCT FROM @hash`. Zero linhas: 410. No lugar do passo 3, apaga qualquer link da conta. Continua gasto depois de reiniciar a API.
   - **Não tem prazo de 1 hora:** vale até ser usado ou sair da configuração. Por isso a API avisa no log, ao abrir, que ele está ligado, e registra o uso só com o id da conta.
   - Mesma regra do `DONO_CODIGO`: 32 caracteres ou mais, letras sem acento, números, `-` e `_`. Fora da regra, ou igual ao `DONO_CODIGO`, a API não abre, e o erro não mostra o valor. Não depende de `DONO_EMAIL`.
9. **`DONO_CODIGO` não muda.** Ele cria a primeira conta e continua sem efeito depois que o dono existe (C20).
10. **Contador próprio por origem** na rota pública, com `limitAttempts`. Conta só código morto.

## Comportamento

| Pedido | Resposta |
|---|---|
| `POST /v1/guests/{id}/password-reset`, dono, convidado liberado | 201 `{link, expira_em}`. O link só aparece nesta resposta |
| Id que não existe ou malformado | 404 `nao_encontrado`, "Esta pessoa não está na lista." |
| Convidado bloqueado | 409 `conflito`, "Desbloqueie a pessoa antes de gerar o link." |
| Id do próprio dono | 409 `conflito`, "Para a sua conta, use o código de emergência do servidor." |
| Quem não é dono / sem sessão / outro site | 403 `so_dono` / 401 / 403 `origem_recusada` |
| `POST /v1/auth/password` `{link, senha}`, com código vivo e senha boa | 204, sem cookie |
| Código usado, vencido, trocado, inventado, malformado ou de conta bloqueada | 410 `link_invalido`, "Este link não vale mais." Um texto só para todos |
| Código de emergência já usado, ou sem a variável na configuração | O mesmo 410 |
| Código vivo e senha curta | 422 no campo `senha`. O código segue valendo |
| Fila de cálculo de senha cheia | A mesma resposta de ocupado de hoje. O código segue valendo |
| Muitos códigos mortos da mesma origem | 429 com `Retry-After` |

As duas rotas usam `sameSite` e `noStore`.

## Steps

1. **Testes primeiro,** vistos falhar:
   - cada linha da tabela, conferida contra o contrato;
   - link × bloqueio, login × troca e bloqueio × troca, nas duas ordens, com `hold` e `waitForLocks`;
   - o mesmo link usado duas vezes ao mesmo tempo: um 204 e um 410. O mesmo com o código de emergência;
   - gerar dois links ao mesmo tempo: só um vale;
   - link vencido e link substituído: 410;
   - duas sessões abertas: as duas caem na troca, e as de outra pessoa ficam;
   - código de emergência: já usado e API reiniciada (410); código novo depois do primeiro (204); sem dono (410); convidado e as sessões dele não mudam; `DONO_CODIGO` não troca senha;
   - configuração: vazia, curta, com símbolo proibido, igual ao `DONO_CODIGO` e sem `DONO_EMAIL`;
   - logs sem código, link, senha e e-mail, inclusive no erro de configuração;
   - migração para cima, para baixo e para cima de novo, com contas já existentes.
2. **Banco:** migração, consultas em `auth.sql` e código gerado pelo sqlc 1.31.1, nunca à mão.
3. **Configuração:** a variável em `config.go`, `app.go`, `compose.yaml` e nos dois `.env.example`, sempre vazia.
4. **Rotas:** as duas da tabela, a mudança no login, a linha nova no bloqueio e o código `link_invalido` em `problem.go`.
5. **Contrato:** `openapi.yaml` com rotas, respostas e exemplos inventados.
6. **Nome antigo na API:** "FastApply" vira "AplicaAi" no texto de `access.go:81`, no exemplo e no título do `openapi.yaml` e no título de `internal/docs/docs.go:23`. O caminho do módulo Go não muda.
7. **`backend/README.md`, "Perdi a senha do dono":** gerar o código do mesmo jeito do primeiro acesso → preencher `DONO_CODIGO_SENHA` → reiniciar a API (na Vercel, publicar de novo) → abrir o link → criar a senha → apagar a variável → reiniciar. Diga que o código é uma senha: não vai para chat, print nem commit.
8. **Documentos do PR** (lista abaixo).
9. **Conferência com a API de verdade:** dono gera link → troca → sessões caem → senha velha falha, nova entra → o mesmo link dá 410. Depois: bloqueia com link vivo (410), e o código de emergência do começo ao fim, com a API reiniciada.
   - Projeto do Compose com nome próprio, portas livres e só dados de teste.
   - **Antes de subir a API, confira que `BANCO_URL` aponta para esse banco.** Ela migra ao abrir e apaga contas sem e-mail. Nunca use 5432, 5173, 8080 nem o Neon. No fim, remova só o que criou.
10. **Checks completos** em `backend/`: `go vet ./...`, `golangci-lint run ./...`, `go test -race -cover ./...`, `go build ./...`, `govulncheck ./...`.

Um PR só. **Proibido:** enviar e-mail ou pedir senha de app, publicar, enviar direto na main, force-push, desligar a proteção da main, enfraquecer, pular ou apagar teste, mexer no FastApply ou em `fastapply-*`, trocar o branch ou atualizar a pasta principal, commitar `.env`, `apply_automation/dados/`, segredo ou dado pessoal, mostrar `.env.local`. Se aparecer dado que não seja de teste, pare e devolva ao PM.

## Documentos que vão no PR

| Arquivo | O que muda |
|---|---|
| `specs/001-acesso-por-convite.md` | Recebe a emenda: C11, C12 (v2), C13, C22 novo, caso de falha no envio (v2), telas, rotas e riscos que falam de e-mail |
| `specs/001-emenda-sem-email.md` | Arquivo solto, copiado para o repositório como registro da aprovação |
| `docs/PRD.md` | Linha Acesso, falha na busca, fluxo "Recuperar senha", dúvida aberta sobre e-mail na Vercel e lista de decisões (entra o 0010) |
| `docs/notas/email-na-v2.md` | Arquivo solto, copiado |
| `adrs/0010-v1-sem-email.md` | Arquivo solto, copiado |
| `adrs/0007-email-gmail-smtp.md` | **Só a linha de status:** "Accepted, adiado para a v2 pelo [0010](0010-v1-sem-email.md)" |
| `AGENTS.md` | Linha "Email" da tabela: "None in v1; the owner sends the reset link by hand", com link para o 0010. O Coder propõe, o PM inclui |
| `plans/APAI-15.md` e `plans/APAI-1-tarefas.md` | Copiados. O `tarefas` solto já parte da versão da main |

`docs/acesso.md` muda na APAI-16, quando as telas existirem. ADRs 0002, 0005 e 0006 e `docs/discovery/` não mudam: o 0010 diz o que vale agora.

## Ordem

- **Depois da APAI-14:** as duas mexem no login, no bloqueio, no `auth.sql` e no contrato.
- **Em paralelo com a APAI-30:** pode. Esta é só API, aquela é só portal.
- **APAI-17 não trava esta tarefa.**

## Out of scope

- Telas (APAI-16).
- Qualquer envio de e-mail (v2, APAI-32).
- Trocar a senha já estando dentro do app, trocar o e-mail e avisar que a senha mudou.
- Limite por origem que funcione atrás da Vercel (APAI-18).

## Risk

- **Código de emergência vazado** dá a conta do dono a quem chegar antes. Fica vazio por padrão, funciona uma vez e o uso aparece no log. Se o link disser que já não vale sem o dono ter usado, troque o código e crie outra senha.
- **O link dá ao dono um jeito de entrar na conta do convidado.** Já aceito nas tarefas. Fica no log, e a pessoa percebe porque a senha dela para de funcionar.
- **Limite por origem:** fica na memória do processo. Atrás da Vercel, várias pessoas podem parecer uma só. Aceito até a APAI-18.
- **@Security:** decisões 4 a 10. Corridas, código de emergência gasto uma vez, nada sensível no log.
- **@Tester:** as corridas nas duas ordens e o caminho de emergência com a API reiniciada.
- **@Reviewer:** ordem das travas, código do sqlc gerado, documentos da lista.
- **@Documenter:** `backend/README.md` e a coerência entre spec, PRD e ADR.
- **Desfazer:** reverter o PR. Tabela e coluna podem ficar no banco sem uso. O código antigo não apaga links no bloqueio: se o PR voltar depois, limpe `password_reset` antes.
