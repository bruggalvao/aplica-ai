# Plan APAI-14 — Bloquear e desbloquear, API e tela

Spec: `specs/001-acesso-por-convite.md` (C15 a C18) · Tarefas: `plans/APAI-1-tarefas.md` (T9) · Jira: [APAI-14](https://projectsbgg.atlassian.net/browse/APAI-14) · Branch: `feat/APAI-14-bloquear-convidado` · Base: `origin/main` em `83a5aa5` · `risk:high`

## Goal

O dono bloqueia e desbloqueia um convidado na tela Convidados. A pessoa bloqueada perde o acesso na hora, e os dados dela ficam.

## Success criteria

- [ ] **C15:** bloquear encerra todas as sessões da pessoa na mesma transação. O próximo pedido dela à API recebe 401. Nada além das sessões é apagado.
- [ ] **C16:** bloqueada com a senha certa vê "Seu acesso está bloqueado". Com a senha errada, vê a mensagem comum.
- [ ] **C17:** desbloqueada entra com a mesma senha.
- [ ] **C18:** o dono não tem o botão na própria linha, e a API recusa o id dele.
- [ ] A tela pede confirmação antes de bloquear. Desbloquear é direto.
- [ ] Login e bloqueio ao mesmo tempo nunca deixam uma sessão viva para quem foi bloqueado.

## Files to read first

- API: `backend/internal/auth/` (`auth.go`, `invite.go`, `password_login.go`, `problem.go` e testes), `backend/internal/database/queries/auth.sql`, `backend/api/openapi.yaml`
- Portal: `frontend/src/telas/Convidados.tsx`, `telas/Entrar.tsx`, `estado/acesso.ts`, `estado/convidados.ts`, `componentes/fluid/morph-dialog/MorphDialog.tsx`, `frontend/e2e/api.ts`
- Desenho: `docs/visuals/APAI-1/` (convidados-bloquear, bloqueado) e a seção Bloqueio do `DESIGN.md`

## Decisões

1. **Sem migração.** `account.blocked_at` existe desde a 00004. Falta só usar.
2. **Bloquear é uma transação com dois comandos, nesta ordem:**
   1. `UPDATE account SET blocked_at = COALESCE(blocked_at, now()) WHERE id = @id AND NOT owner` (`:execrows`)
   2. `DELETE FROM session WHERE account_id = @id`

   Não junte os dois num comando só: o `DELETE` precisa enxergar a sessão que um login acabou de gravar.
3. **O login confere o bloqueio dentro da transação dele**, com `SELECT blocked_at IS NOT NULL ... FOR SHARE` na conta, antes de `startSession`. Conferir em `FindPasswordAccount` não basta, porque o bloqueio pode chegar durante o cálculo da senha. Sem o `FOR SHARE`, os dois passam juntos.
4. **A resposta de bloqueado só sai depois da senha certa.** Os erros contados são apagados, como em toda senha certa, então a transação precisa ser confirmada (devolver erro dentro de `BeginFunc` desfaria isso). Não cria sessão, não manda cookie e não encerra a sessão que já existia no navegador.
5. **Segunda trava:** `FindSession` também exige `account.blocked_at IS NULL`.
6. **O portal decide pelo código, não pelo 403.** O login também usa 403 para `origem_recusada`. `Recusa` ganha `codigo: string | null`.
7. **A confirmação reaproveita o `MorphDialog`:** painel embaixo no celular, janela no centro no computador. Sem componente nem dependência nova.

## Comportamento

**API**

| Pedido | Resposta |
|---|---|
| `PUT /v1/guests/{id}/block` de um convidado, bloqueado ou não | 204 |
| `DELETE /v1/guests/{id}/block`, bloqueado ou não | 204. Não revive sessões antigas |
| Id que não existe ou malformado | 404 `nao_encontrado`, "Esta pessoa não está na lista." |
| `PUT` com o id do dono, também em maiúsculas | 409 `conflito`, "O dono do app não pode ser bloqueado." |
| Quem não é dono / sem sessão / outro site | 403 `so_dono` / 401 / 403 `origem_recusada`, como nos convites |
| Login de bloqueado, senha certa | 403 `acesso_bloqueado`, "Seu acesso está bloqueado. Para voltar, fale com quem convidou você." |
| Login de bloqueado, senha errada | 401 idêntico ao de hoje, e conta como erro |
| Login com o limite de erros atingido | 429, antes de qualquer outra resposta |
| `GET /v1/guests` | Cada pessoa ganha `bloqueada` (boolean, obrigatório). `GET /v1/account` não muda |

**Portal**

| Situação | O que acontece |
|---|---|
| Linha do convidado | "Pode entrar" + "Bloquear", ou "Acesso bloqueado" + "Desbloquear". Nome acessível `Bloquear: <e-mail>` / `Desbloquear: <e-mail>` |
| Toque em "Bloquear" | Abre "Bloquear <e-mail>?" com "A pessoa perde o acesso, e a busca de vagas dela para. Os dados ficam guardados, e você pode desbloquear depois." e os botões "Bloquear" e "Cancelar". Foco começa em "Cancelar" |
| Cancelar, Esc ou toque fora | Nenhum pedido. O foco volta ao botão da linha |
| Confirmar | Fecha, faz um pedido só, relê a lista, avisa "Acesso bloqueado", foco no título "Pessoas" |
| Desbloquear | Um pedido só, relê a lista, avisa "Acesso liberado", foco no título "Pessoas" |
| 404 | Mostra o texto da API e relê a lista |
| Sem resposta | "Não deu para confirmar. Confira a lista." e relê a lista |
| Erro 500 | Mensagem comum de erro, sem dizer que mudou |
| Sem internet | "Sem internet. O acesso não foi mudado." Nenhum pedido |
| 401, ou outra conta entrou no meio | Como já é ao cancelar convite |
| Login com `acesso_bloqueado` | Troca o formulário pelo cartão "Seu acesso está bloqueado", "Para voltar, fale com quem convidou você. Seus dados continuam guardados, e a busca de vagas está parada.", botão "Voltar para Entrar". Foco no título |
| "Voltar para Entrar" | Formulário limpo, sem guardar a senha. Nada fica salvo no aparelho nem no endereço |

O desenho mostra "Link de nova senha" na linha. **Não coloque agora**, é da APAI-16.

## Steps

1. **Testes da API primeiro**, vistos falhar:
   - cada linha da tabela, com as respostas conferidas contra o contrato;
   - bloqueio com duas sessões abertas: as duas caem, as de outra pessoa ficam, e a linha da conta continua igual fora `blocked_at`;
   - a segunda trava: com `blocked_at` marcado direto no banco e a sessão ainda lá, a resposta é 401;
   - login × bloqueio nas duas ordens, com `hold` e `waitForLocks`: sempre termina sem sessão;
   - as rotas novas em `TestOnlyTheOwnerUsesTheInviteRoutes`, `TestAnotherWebsiteCannotGenerateOrCancelInvites` e `TestEveryAccessRouteWithASessionRenewsIt`.
2. **API:** consultas em `auth.sql`, código gerado pelo sqlc 1.31.1 (nunca à mão), as duas rotas com `ownerOnly`, login, `FindSession`, `ListPeople`, código novo em `problem.go`.
3. **Contrato:** `openapi.yaml` com as rotas, `Pessoa.bloqueada`, o código `acesso_bloqueado` e o 403 do login com os dois motivos.
4. **Portal:** `pedir` aceita `PUT`, e 204 sem corpo vale para `PUT` e `DELETE` (`GET` e `POST` não mudam); `codigo` em `Recusa`; `Pessoa = Conta & { bloqueada: boolean }`; linha, confirmação e cartão de bloqueado.
5. **Testes do portal:** cada linha da tabela, toque duplo e dono sem botão. O jsdom não tem `showModal` nem `close`: simule os dois só nos testes. O teste "sem botões nas pessoas" **muda a expectativa, não some**: dono sem botão, convidado com um. Diga isso no PR.
6. **Playwright nos três aparelhos:** bloquear, cancelar, desbloquear e login bloqueado. E-mail longo não estoura a linha nem a janela, e os botões têm 44 px ou mais. O ajudante `problema` ganha `codigo` opcional.
7. **Conferência com a API de verdade**, dono e convidado em dois navegadores: bloqueia → convidado recarrega e cai em Entrar → senha certa mostra bloqueado, errada mostra a mensagem comum → desbloqueia → entra com a mesma senha.
   - Projeto do Compose com nome próprio, portas livres (sugestão: 5183, 8183 e 5443) e só dados de teste.
   - **Antes de subir a API, confira que `BANCO_URL` aponta para esse banco.** Ela migra ao abrir e apaga contas sem e-mail. Nunca use 5432, 5173, 8080 nem o Neon. No fim, remova só o que criou.
8. **`backend/README.md`:** bloqueio junto de "Convidar alguém". Copie este plano para o PR.
9. **Checks completos:**
   - `backend/`: `go vet ./...`, `golangci-lint run ./...`, `go test -race -cover ./...`, `go build ./...`, `govulncheck ./...`
   - `frontend/`: `npm ci`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`

Um PR só. **Proibido:** publicar, enviar direto na main, force-push, enfraquecer, pular ou apagar teste, mexer no FastApply ou em `fastapply-*`, trocar o branch ou atualizar a pasta principal, commitar `.env`, `apply_automation/dados/`, segredo ou dado pessoal, mostrar `.env.local`. Se aparecer dado que não seja de teste, pare e devolva ao PM.

## Out of scope

- Parar e voltar a busca automática (fica para a spec da busca, que vai consultar `blocked_at`).
- Nova senha e o link na linha (APAI-15 e 16), limite por origem (APAI-18).
- Apagar conta, motivo do bloqueio, histórico e aviso por e-mail.
- Derrubar na hora um portal já aberto (ver Risk).

## Risk

- **Portal já aberto:** as telas do convidado ainda usam dados simulados e quase não falam com a API. Quem estiver com ele aberto só cai em Entrar ao recarregar. A API já recusa tudo desde o bloqueio, então nenhum dado do servidor sai. Cada tela que passar a usar a API deve tratar 401 com `carregar()`.
- **Convite para e-mail bloqueado:** segue 409, e o caminho certo é desbloquear.
- **@Security:** corrida entre login e bloqueio (decisões 2 e 3), bloqueio revelado só com a senha certa, `AND NOT owner` no SQL.
- **@Tester:** as duas ordens da corrida, duas sessões abertas, fluxo com a API de verdade.
- **@Reviewer:** transação confirmada na resposta de bloqueado, decisão por `codigo`, código do sqlc gerado.
- **@Designer:** confirmação e tela de bloqueado contra o desenho, nos dois temas e nos três aparelhos.
- **@Documenter:** `docs/acesso.md` ainda diz que o bloqueio não existe. Na mensagem de e-mail que já tem conta, a pessoa pode estar bloqueada.
- **Desfazer:** reverter o PR. Não há migração, mas o código antigo ignora `blocked_at`: quem estiver bloqueado voltaria a entrar.
