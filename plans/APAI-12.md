# Plan APAI-12 — API de convites

Spec: `specs/001-acesso-por-convite.md` (C1, C3, C4, C5, C19) · Tarefas: `plans/APAI-1-tarefas.md` · Jira: [APAI-12](https://projectsbgg.atlassian.net/browse/APAI-12) · Branch: `feat/APAI-12-convites` · Base: `origin/main` em `7c9646d` · `risk:high`

Depende só da APAI-8, já na `main`. O link no Jira que diz "bloqueada pela APAI-11" é antigo e não vale.

## Goal

O dono gera, troca, lista e cancela convites pela API. Um convidado não usa nenhuma dessas rotas. A tela é da APAI-13.

## Success criteria

- [ ] O link só aparece na resposta da criação. A lista nunca devolve link, código ou hash (C1).
- [ ] Gerar outro convite para o mesmo e-mail invalida o anterior. Cancelar também (C3, C4).
- [ ] Pedidos simultâneos para o mesmo e-mail deixam um só convite, e só um link funciona.
- [ ] E-mail que já tem conta é recusado, sem gerar link (C5).
- [ ] Convidado recebe 403 nas três rotas. Sem login, 401 (C19).
- [ ] O link gerado cria a conta de verdade pelas rotas da APAI-8.

## Files to read first

- `backend/internal/auth/auth.go`, `session.go`, `access.go`: rotas, `sameSite`, `useSession`, `current`, `newToken`, `hashToken`, o 404 de `endSession`.
- `backend/internal/auth/account.go`: `normalizeEmail`, `findInvitation`, `saveAccount`.
- `backend/internal/auth/password_login.go`: `emailField`, `maxEmailBytes`.
- `backend/internal/database/queries/auth.sql` e `migrations/00004*`: a tabela `invite` já existe.
- `backend/internal/problem/problem.go`, `backend/internal/request/request.go`, `backend/api/openapi.yaml`.
- `backend/internal/auth/harness_test.go`, `account_test.go`, `session_renewal_test.go`: ajudantes e testes que já existem.
- `frontend/src/estado/rota.ts`: o formato do endereço, `#convite/<código>`. Só leitura.

## Contrato

Vale para as três rotas: exigem sessão do dono, checada no servidor; respostas com `Cache-Control: no-store` (já vem de `requireSession`); erros no formato de sempre (RFC 9457). Datas como nas outras rotas.

### `GET /v1/guests` → 200

```json
{
  "pessoas": [
    { "id": "…", "email": "dona@exemplo.com", "dono": true, "criada_em": "2026-12-01T12:00:00.000Z" },
    { "id": "…", "email": "lia@exemplo.com", "dono": false, "criada_em": "2026-12-02T12:00:00.000Z" }
  ],
  "convites": [
    { "id": "…", "email": "ana@exemplo.com", "criado_em": "2026-12-22T14:10:00.000Z", "expira_em": "2026-12-23T14:10:00.000Z" }
  ]
}
```

- `pessoas`: o dono primeiro, depois por `criada_em` crescente (desempate por `id`). Contas só de Discord, sem e-mail, ficam de fora: elas somem na APAI-11.
- `convites`: só os que ainda valem, o mais novo primeiro (desempate por `id`). Vencido não aparece.
- Listas vazias são `[]`, nunca `null`.
- `bloqueada` **não** entra agora: bloquear só existe na APAI-14, que acrescenta o campo sem quebrar nada.

### `POST /v1/invites` com `{ "email": "ana@exemplo.com" }` → 201

```json
{
  "id": "…",
  "email": "ana@exemplo.com",
  "criado_em": "2026-12-22T14:10:00.000Z",
  "expira_em": "2026-12-23T14:10:00.000Z",
  "link": "https://portal.exemplo/#convite/<código>"
}
```

- O `link` usa o endereço do portal já configurado (`PORTAL_URL`), nunca o `Host` do pedido. Vale 24 horas e uma vez só.
- Serve também para **trocar**: se havia convite para o e-mail, o antigo morre e o novo tem outro `id`.
- O e-mail é normalizado (sem espaço nas pontas, minúsculo) antes de tudo, e volta assim.

### `DELETE /v1/invites/{id}` → 204, sem corpo

### Erros

| Status | `codigo` | Quando | Rotas |
|---|---|---|---|
| 400 | `dados_invalidos` | corpo que não é JSON | POST |
| 401 | `sem_sessao` | sem login | todas |
| 403 | `so_dono` (**novo**) | logado, mas não é o dono: "Só o dono do app pode fazer isso." | todas |
| 403 | `origem_recusada` | pedido vindo de outro site | POST, DELETE |
| 404 | `nao_encontrado` | convite desconhecido, malformado, usado, trocado, vencido ou já cancelado. Sempre a mesma resposta | DELETE |
| 409 | `conflito` | o e-mail já tem conta, inclusive a do próprio dono: "Este e-mail já tem conta. Nenhum convite foi gerado." | POST |
| 413 | `pedido_grande` | corpo acima do limite | POST |
| 422 | `validacao_falhou`, campo `email` | vazio: "Escreva o e-mail da pessoa."; inválido ou acima de 254 bytes: "Este e-mail não é válido." | POST |
| 500 | `erro_interno` | falha nossa | todas |

### Para a tela (APAI-13)

- O link só existe na resposta do POST. Se a pessoa sair da tela, precisa gerar outro. Não guarde em `localStorage`.
- Toque duplo não deixa dois convites, mas o segundo pedido invalida o link do primeiro. A tela trava o botão durante o envio e mostra o link da **última** resposta.
- 404 ao cancelar significa "esse convite não está mais pendente": busque a lista de novo.
- Para mostrar ou esconder o menu, use o `dono` que `GET /v1/account` já devolve. Esconder é só conforto: quem protege é o 403 daqui.

## Dados

Sem migração: `invite` já tem `email` e `token_hash` únicos. Consultas novas em `auth.sql`, geradas com o sqlc 1.31.1 (nomes são sugestão):

```sql
-- name: ListPeople :many
SELECT id, email, owner, created_at FROM account
WHERE email IS NOT NULL ORDER BY owner DESC, created_at, id;

-- name: ListLiveInvites :many
SELECT id, email, created_at, expires_at FROM invite
WHERE expires_at > now() ORDER BY created_at DESC, id DESC;

-- name: SaveInvite :one
-- Um id novo na troca: cancelar por uma tela antiga não pode matar o convite novo.
INSERT INTO invite (email, token_hash, expires_at)
VALUES (@email, @token_hash, now() + make_interval(secs => @lifetime_seconds))
ON CONFLICT (email) DO UPDATE SET id = EXCLUDED.id, token_hash = EXCLUDED.token_hash,
    created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at
RETURNING id, created_at, expires_at;

-- name: HasAccount :one
SELECT EXISTS (SELECT 1 FROM account WHERE email = @email);

-- name: DeleteInvite :execrows
DELETE FROM invite WHERE id = @id AND expires_at > now();

-- name: DeleteExpiredInvites :exec
DELETE FROM invite WHERE expires_at <= now();
```

O comentário no arquivo final fica em inglês, como os outros. `ListPeople` traz só o que a resposta usa, sem hash de senha.

### A ordem que evita a corrida

No POST, depois de validar:

1. Apagar os convites vencidos, **fora** da transação (mesma ideia do `SweepLoginFailures`), para não guardar o e-mail de quem nunca aceitou.
2. Numa transação: **primeiro `SaveInvite`, depois `HasAccount`, em dois comandos separados.** Se há conta, desfaz tudo e responde 409.
3. Só depois do commit, responder com o link.

Por que nessa ordem: a pessoa pode aceitar o convite antigo no mesmo instante em que o dono gera outro.

- Se o aceite ganha, `SaveInvite` espera ele terminar, e `HasAccount` já enxerga a conta: 409 e nenhum convite sobra.
- Se a troca ganha, o `UseInvite` do aceite não acha mais o código antigo: 410 e nenhuma conta nasce.
- Checar a conta **antes** deixaria um convite vivo para quem já tem conta. Não inverta nem junte num comando só, e deixe o motivo num comentário curto.

O 409 desfeito também preserva um convite que já existisse, porque nada foi salvo.

## Steps

Cada passo começa pelo teste, que precisa falhar antes do código.

1. **Só o dono.** Em `backend/internal/auth/invite.go`, um protetor único (por exemplo `ownerOnly(next)`): `sameSite`, depois `useSession`, depois `current(ctx).Owner`. Recusa antes de ler o corpo ou o `id`. As três rotas usam ele, e as APAI-14 e 15 vão reaproveitar. Código novo `so_dono` em `problem.go`.
   Verificar: convidado recebe 403 `so_dono` e sem login 401 nas três rotas, com nada mudado no banco. Corpo inválido de convidado também dá 403.
2. **Criar e trocar.** Consultas, sqlc e `POST /v1/invites`, com `newToken` e `hashToken`.
   Verificar:
   - o link leva ao portal configurado, passa em `/v1/invites/check` e cria uma conta que **não** é dona; no banco só há o hash; validade de 24 h; `no-store`;
   - trocar dá 410 no link antigo e outro `id`; o link novo funciona;
   - 8 ou mais pedidos simultâneos para o mesmo e-mail, todos 201: uma linha no banco e exatamente um link que funciona;
   - e-mail com conta dá 409 sem `link` e sem linha nova, com maiúsculas e espaços, e também para o do dono;
   - e-mail vazio, sem `@`, no formato `Nome <a@b.com>`, com NUL, acima de 254 bytes, ausente e de tipo errado dão 422 no campo `email`; a regra é a do `config.go` (`mail.ParseAddress` igual ao texto), depois de normalizar;
   - corrida entre aceitar o antigo e gerar outro, repetida e com largada junta: nunca sobra conta **e** convite para o mesmo e-mail. Inclua um caso determinístico, com uma transação aberta segurando o aceite;
   - vencidos de outros e-mails são apagados; os que valem ficam.
3. **Listar.** `GET /v1/guests`.
   Verificar: ordem; conta só de Discord e convite vencido não aparecem; o texto cru da resposta não contém `link`, o código nem o hash; listas vazias são `[]`.
4. **Cancelar.** `DELETE /v1/invites/{id}`.
   Verificar: 204 e o link passa a dar 410; os outros convites ficam; desconhecido, malformado, vencido, usado, trocado e repetido dão o **mesmo** 404; o `id` antigo não cancela o convite novo.
5. **Outro site e registros.** POST e DELETE de outra origem dão 403 `origem_recusada`. Nem e-mail nem link aparecem nos logs, também quando o banco falha. As três rotas entram no teste que já confere a renovação da sessão (`session_renewal_test.go`).
6. **Contrato e textos.** `openapi.yaml`: as três rotas numa tag `Convidados`, respostas e erros da tabela, `so_dono` na lista de códigos, `link` só no esquema da criação. `backend/README.md`: a frase que descreve o que a API faz e um trecho curto de como o dono convida alguém pelo Swagger enquanto a tela não existe.
7. **Regra pendente, uma linha.** Nas regras do projeto em `AGENTS.md`:
   `- A PR that changes .github/, a test command or a test configuration is always risk:high, and Reviewer and Security confirm in the run logs that the tests really ran.`
   Cabe aqui porque é só texto, o PM autorizou e este PR já é `risk:high`. Nada em `.github/` muda.
8. **Conferência final**, em `backend/`: `go build ./...`, `go vet ./...`, `golangci-lint run ./...`, `go test -race -count=1 -cover ./...`, `govulncheck`, sqlc sem diferença. No PR, as cinco verificações obrigatórias verdes.

Inclua este arquivo no PR.

## Out of scope

- Tela Convidados e menu (APAI-13), bloquear e desbloquear (APAI-14), link de nova senha (APAI-15), remover o Discord (APAI-11).
- Enviar o convite por e-mail: o dono copia o link e manda por onde quiser.
- Limite de tentativas nestas rotas: só o dono, já logado, passa. Adivinhar o código continua barrado em `/v1/invites/check` e `/v1/accounts`.
- Migração, camada nova, opção de validade, paginação e qualquer arquivo de `frontend/`.

## Risk

**Alto:** decide quem entra no app.

- **Desfazer:** reverter o PR. Não há migração. Convites já gerados continuam na tabela e vencem em 24 h.
- **Para `@Security`:** a permissão é checada no servidor, num protetor só, antes de ler o pedido. O link sai uma vez, em resposta `no-store`, e o código fica depois do `#`, que o navegador não envia ao servidor. Quem tiver o link cria a conta: é o combinado da spec, limitado por 24 h, uso único e cancelamento. Dizer ao dono que um e-mail já tem conta é o C5; convidado e desconhecido não chegam a essa resposta.
- **Para `@Tester`:** as duas corridas (oito gerações juntas; aceite contra troca) são o ponto mais frágil. Prove também que inverter `SaveInvite` e `HasAccount` faz o teste falhar.
