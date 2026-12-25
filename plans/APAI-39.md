# Plan APAI-39 — Excluir a própria conta, API e tela

Spec: `specs/003-perfil-e-conta.md` (P10, P11) · Tarefas: `plans/003-004-tarefas.md` · Jira: [APAI-39](https://projectsbgg.atlassian.net/browse/APAI-39) · Branch: `feat/APAI-39-excluir-conta` · Base: `origin/main` em `1548b5f` ou depois · API e portal · `risk:high`

Versão de 2026-12-25. Substitui a de 24/12. Mudou: pede a **senha atual** (aprovado pelo usuário em 25/12), inclui `account_job` e não depende mais da APAI-31.

## Goal

A pessoa convidada confirma com a senha atual e apaga a conta e tudo que é dela, na hora. O dono não consegue se apagar.

## Success criteria

- [ ] **P10:** a confirmação diz o que some e pede a senha atual. Com a senha certa, somem conta, perfil, vagas recebidas com marcas e notas (`account_job`), candidaturas, entrevistas, sessões, convite, pedido de senha e erros de login. A pessoa volta para Entrar, com "Sua conta foi excluída."
- [ ] **Senha errada:** nada é apagado, a sessão continua aberta e o erro aparece no campo.
- [ ] **Força bruta:** 10 senhas erradas em 15 minutos bloqueiam por 15 minutos, somando os erros daqui com os de Entrar, em todas as instâncias da API.
- [ ] O mesmo e-mail só entra de novo com convite novo, e começa do zero.
- [ ] **P11:** o dono recebe 409, mesmo chamando a API direto e com a senha certa. A tela explica no lugar do botão.
- [ ] Nada de outra pessoa muda, e a vaga em `job` continua lá.
- [ ] Toque duplo, duas abas, login, bloqueio ou troca de senha no mesmo instante: ou apaga tudo, ou não apaga nada.
- [ ] A senha não aparece em log, endereço, armazenamento do navegador nem mensagem entre abas.

## Files to read first

- `backend/internal/auth/`: `auth.go`, `access.go` (`logout`), `password_login.go`, `login_limit.go`, `password_reset.go` (`savePassword`), `session.go`, `export_test.go`, `harness_test.go`
- Testes que servem de modelo: `login_concurrency_test.go`, `password_reset_test.go` (senha trocada ou conta bloqueada durante o cálculo)
- `backend/internal/database/queries/auth.sql`, `backend/api/openapi.yaml` (`/v1/auth/login`, `LimiteDoLogin`)
- `frontend/src/telas/Perfil.tsx`, `telas/Convidados.tsx` (diálogo de bloquear), `telas/Entrar.tsx`, `componentes/PainelDeCargos.tsx` (`useTeclado`), `estado/sessao.ts`, `estado/envio.ts`, `estado/acesso.ts`
- `docs/DESIGN.md`, `docs/visuals/design-v1/perfil.html`, `docs/visuals/APAI-1/convidados-bloquear.html`

## Decisões da API

1. **Rota `POST /v1/account/delete`,** com corpo `{"senha": "..."}`. Não `DELETE` com corpo: o padrão HTTP (RFC 9110) não dá sentido a corpo em `DELETE`, e um proxy no caminho pode descartar ou recusar. Senha em endereço ou cabeçalho está fora de questão. A API já usa `POST` para ação, em `/v1/auth/logout`. Nenhum `DELETE` atual tem corpo.
2. **`sameSite(requireSession(...))`, como o logout,** e não `useSession`: a renovação poderia devolver o cookie que a resposta apaga. A conta é sempre a da sessão; o pedido não leva id nem e-mail.
3. **Senha errada é 422 `validacao_falhou`, com `campos: [{campo: "senha", mensagem: "Senha incorreta."}]`.** Nunca 401: no portal, 401 quer dizer "a sessão acabou" e tiraria a pessoa da conta. O 422 já cai no campo certo em `useEnvio`.
4. **O limite é o do login.** Reaproveitar `attemptPassword` com o e-mail da sessão: ele conta em `login_failure`, usa a trava por e-mail, as 4 vagas de cálculo e a comparação que já existem. Um limite próprio daria mais 10 tentativas a quem achou uma sessão aberta. Consequência aceita: 10 erros aqui também seguram Entrar por 15 minutos, e vice-versa.
5. **Ordem das conferências:**
   1. origem e sessão;
   2. dono: 409, antes de ler o corpo. Não conta tentativa;
   3. corpo e senha preenchida. Sem regra de tamanho, como no login;
   4. vaga de cálculo livre, senão 429 com `Retry-After: 1`. Não conta tentativa;
   5. `attemptPassword`: bloqueado é 429; conta que já não existe é 401; senha errada é 422;
   6. a transação do item 6.
6. **Uma transação, com o prazo `saveTimeout`:**
   1. `lockEmail`, sempre primeiro, como no login e na troca de senha;
   2. **um comando só**, que confere e apaga:

      ```sql
      DELETE FROM account
      WHERE id = @id AND password_hash = @password_hash AND NOT owner AND blocked_at IS NULL;
      ```

      `@password_hash` é o que `attemptPassword` conferiu. O resto some por `ON DELETE CASCADE`;
   3. zero linhas: desfaz e responde 401 `sem_sessao`. A senha mudou, a pessoa foi bloqueada ou a conta já saiu, e nos três casos a sessão dela já acabou;
   4. apaga `invite` pelo e-mail e `login_failure` pelo hash do e-mail. Essas duas tabelas não têm ligação com a conta.

   O cookie só é apagado depois da gravação. **Não travar a linha antes com `FOR SHARE` ou `FOR UPDATE`:** o comando único já espera quem estiver gravando e confere de novo.
7. **Segundo pedido que chega depois da exclusão:** `attemptPassword` já terá gravado uma tentativa para um e-mail sem conta. Nesse caso (`found.ID` vazio), apagar `login_failure` desse e-mail antes do 401, para não sobrar nada. Se `found.ID` for de outra conta, só 401: a contagem é dela.
8. **Login no mesmo instante.** Se gravou a sessão antes, a cascata a apaga. Se chegou depois, `LockLoginAccount` não acha a conta, e hoje isso vira 500. Passa a responder o mesmo 401 de senha errada (`errWrongCredentials`), sem abrir sessão.
9. **Sem migração.** Todas as tabelas com `account_id` já têm cascata, inclusive `account_job`. `job` é de todos e fica.
10. **Log:** "conta excluída", só com o id da conta. Sem e-mail, senha ou corpo.

Aceito: outra aba da mesma pessoa que esteja **gravando** algo novo no instante da exclusão pode receber 500, porque a conta sumiu no meio. Nada fica gravado.

## Contrato

| Pedido a `POST /v1/account/delete` | Resposta |
|---|---|
| Convidado, senha certa | 204, cookie apagado |
| Senha errada | 422 `validacao_falhou`, campo `senha`, "Senha incorreta." |
| Sem senha, vazia ou de outro tipo | 422, campo `senha`, "Escreva a sua senha." Não conta tentativa |
| Corpo que não é JSON / maior que 128 KiB | 400 / 413. Não conta tentativa |
| 10 erros em 15 minutos, mesmo com a senha certa | 429 `muitas_tentativas`, `Retry-After` até 900 |
| 4 senhas já em cálculo | 429, `Retry-After: 1`. Não conta tentativa |
| Dono | 409 `conflito`, "A conta do dono não pode ser excluída." |
| Sem sessão, bloqueado, senha trocada no meio ou segunda vez | 401 `sem_sessao` |
| Outro site | 403 `origem_recusada` |

Todas com `Cache-Control: no-store`. No `openapi.yaml`, dizer também em `/v1/auth/login` que os dois lugares somam os erros.

## Decisões do portal

1. **Linha nova em `SuaConta`,** a última. A APAI-31 depois põe "Instalar" acima dela. O dono vê o texto, sem botão.
2. **O diálogo mora em `Perfil()`,** não em `SuaConta`. `SuaConta` é desenhada em dois lugares e troca quando o perfil termina de carregar: um diálogo dentro dela fecharia sozinho e perderia a senha. Fica fora do `<form>` do Perfil.
3. **Componente próprio,** `componentes/ExcluirConta.tsx`: `MorphDialog`, um `<form noValidate>`, `CampoSenha` ("Sua senha atual", `name="senha"`, `autoComplete="current-password"`) e `useEnvio`. Enter no campo envia, como em Entrar.
4. **Teclado do celular:** o painel fica embaixo e o teclado cobriria o campo e os botões. Mover `useTeclado` de `PainelDeCargos.tsx` para `lib/` sem mudar o que faz, e usar nos dois. Se não couber, o conteúdo rola.
5. **Foco ao abrir:** no computador, no campo; no celular, em "Cancelar", para o teclado não esconder o que some. É a regra de `PainelDeCargos`. O texto do que some é ligado ao diálogo com `aria-describedby` (propriedade opcional nova em `MorphDialog`).
6. **Foco depois:** senha errada, volta ao campo; cancelar, volta ao botão da linha; excluída, vai para o aviso em Entrar.
7. **A senha só existe no estado do componente do diálogo.** Não entra em loja, `localStorage`, `sessionStorage`, endereço, `console` nem canal entre abas. O componente sai da tela ao fechar, e a senha sai junto: reabrir mostra o campo vazio. Com senha errada ou sem internet, o texto fica, para a pessoa corrigir, como em Entrar.
8. **Enquanto envia:** botões e campo travados, texto "Excluindo...", e Esc ou toque fora não fecham. Um pedido por vez.
9. **`pedir('POST', '/v1/account/delete', { senha }, true)`** em `acesso.ts`: o `true` aceita o 204. Chamar dentro de `comAMesmaConta`.
10. **Depois do 204:** ação nova em `useSessao`, no caminho de `sair`: descarta pedidos em andamento, `situacao: 'fora'`, `conta: null`, `contaExcluida: true`, `senhaSalva: false`, e avisa as outras abas com o mesmo `null` de hoje. Não chamar logout: a sessão já acabou. As lojas se limpam pelo `esquecerDados()`, que já roda na troca de conta.
11. **`contaExcluida` segue o modelo de `senhaSalva`:** só em memória, Entrar mostra "Sua conta foi excluída.", e volta a `false` quando alguém entra, nesta aba ou em outra, ou quando uma senha nova é salva por link. As outras abas vão para Entrar sem o aviso.
12. **Nada a apagar no aparelho:** o Perfil não grava mais nada lá, e o que era antigo sai ao entrar. Não tocar em `fastapply:*`; o tema é do aparelho e fica.

| Resposta | A tela |
|---|---|
| 422 no campo | "Senha incorreta." embaixo do campo |
| 429 | Texto da API e botão travado pelo tempo pedido |
| 401 | Entrar, **sem** dizer que excluiu |
| Sem internet antes de enviar | "Sem internet. Sua conta não foi excluída." |
| Sem resposta | Conferir `GET /v1/account` sem fechar o diálogo. 401: Entrar, sem afirmar nada. Qualquer outra coisa: "Não deu para confirmar. Tente de novo." |
| Outro erro | "Algo deu errado. Tente de novo em instantes." |

## Textos

- **Linha:** "Apaga tudo na hora, sem volta", botão "Excluir minha conta" (`fantasma`, em `texto-erro`).
- **Diálogo:** título "Excluir sua conta?". Texto: "Some na hora: seu perfil, suas vagas marcadas, notas, candidaturas e entrevistas. Não dá para desfazer. Para voltar, você precisa de um convite novo."
- **Campo:** "Sua senha atual". **Botões:** "Excluir minha conta" (`perigo`) e "Cancelar".
- **Dono, no lugar da linha:** "Você é o dono do app. A conta do dono não pode ser excluída."

## Spec e documentos no mesmo PR

Aprovado pelo usuário em 25/12/2026. O Coder troca só o que está aqui:

- **`specs/003-perfil-e-conta.md`, critério 10:**

  > 10. "Excluir minha conta" pede confirmação dizendo o que some **e a senha atual** (decisão do usuário em 25/12/2026, para uma sessão esquecida aberta não apagar a conta). Senha errada não apaga nada, mostra o erro no campo e não sai da conta. Depois de 10 erros, somados aos de Entrar, espera 15 minutos. Confirmada, apaga conta, perfil, vagas recebidas, marcações, notas, candidaturas, entrevistas, sessões, convites, pedidos de senha e erros de login, e volta para Entrar. O e-mail só entra de novo com convite novo.

- **Mesma spec, "Risks and open questions":** "Decidido pelo usuário em 25/12/2026: pedir a senha atual para excluir a conta (item 10)."
- **`docs/DESIGN.md`, "Excluir minha conta"** (o Designer confere): "confirmação que diz o que some e pede a senha atual. O dono não pode se excluir: no lugar do botão, a tela explica." A frase atual, "O dono precisa passar o papel antes", promete algo fora da v1.
- **`plans/APAI-39.md`:** cópia deste arquivo, sem mudar.
- **`backend/README.md`:** como a exclusão funciona. **`README.md`:** tirar "excluir a conta" da lista do que falta.

## Steps

Testes primeiro. API em `backend/internal/auth/delete_account_test.go`, com PostgreSQL próprio via `TESTE_BANCO_URL`:

1. **Limpeza total, com a lista de tabelas lida do banco** (todas do esquema `public`, menos a do goose):
   1. criar B com dados em todas as tabelas e uma vaga em `job` entregue às duas pessoas; anotar o total de linhas de cada tabela;
   2. criar A também com tudo: `account`, `session` em dois aparelhos, `invite` (gravado direto), `password_reset`, `login_failure`, `profile`, `account_job` com favorita, descartada e nota, `application`, `application_stage` e `interview`;
   3. conferir que **toda** tabela cresceu, menos `job`. Tabela nova sem dados no teste falha aqui, e é assim que a APAI-41 e as próximas não escapam;
   4. A exclui: os totais voltam aos anotados, e o e-mail e o id de A não aparecem em nenhuma linha. B continua lendo tudo que é seu, e a vaga continua em `job`.
2. **Senha errada, vazia, ausente e de outro tipo:** nada muda em nenhuma tabela além da contagem de erros, e a sessão ainda responde em `GET /v1/account`.
3. **Limite:** 6 erros aqui e 4 em Entrar bloqueiam os dois, inclusive com a senha certa; vale com duas instâncias; 20 pedidos juntos não passam de 10 conferências de senha; 429 por falta de vaga não conta.
4. **Recusas:** dono com a senha certa, sem sessão, bloqueado, outro site, segunda vez. Conferir que o dono não gasta tentativa.
5. **Voltar:** a senha antiga não entra; um convite novo para o mesmo e-mail cria conta vazia.
6. **Concorrência com `-race`,** parando na conferência da senha com `WrapVerify`:
   - senha trocada por link no meio: 401, a conta fica e a senha nova entra;
   - bloqueio no meio: 401, a conta fica bloqueada e com os dados;
   - login já conferido quando a conta some: 401 `credenciais_invalidas`, nenhuma sessão e nenhum 500;
   - login gravando antes da exclusão: a sessão nova também some;
   - duas exclusões juntas: um 204 e um 401, sem sobra em `login_failure`.
7. **Falha do banco no meio da transação:** nada é apagado e o cookie continua.
8. **Log:** sem senha e sem e-mail, no sucesso e na falha.
9. **Portal** (Vitest): cada linha da tabela de respostas; foco e Esc; toque duplo; perfil que termina de carregar com o diálogo aberto; reabrir com o campo vazio; dono sem botão; `contaExcluida` aparece e some; a outra aba sai; senha fora de lojas, armazenamento, endereço, `console` e canal.
10. **e2e** nos três projetos e nos dois temas, com a API simulada: excluir por teclado e por toque, senha errada e depois certa, 360px sem passar da borda e campo com 16px ou mais.
11. **À mão, uma vez,** com a API de verdade em banco local de teste e só contas inventadas.

Rodar no `backend/`: `go vet ./...`, `golangci-lint run ./...`, `sqlc generate` sem diferença, `go test -race -cover ./...`, `go build ./...`, `govulncheck`. No `frontend/`: `npm ci`, `lint`, `format:check`, `typecheck`, `test`, `build`, `test:e2e`. Os cinco checks do GitHub precisam ficar verdes.

## Proibido

Portas 5432, 5173 e 8080; Neon; conta ou senha real; segredo ou dado pessoal no commit; mexer no FastApply; enfraquecer, pular ou apagar teste; publicar. Dado que não seja de teste: pare e devolva ao PM.

O teste "o dono gera, copia e fecha o link de nova senha" falha às vezes no iPhone simulado e tem card próprio. Se cair aqui, registrar no PR; não mexer nele.

## Ordem

APAI-15, 36, 37 e 38, todas na `main` → **APAI-39** → primeira publicação. **Não depende da APAI-31.** As duas mexem em `SuaConta`: uma de cada vez.

## Out of scope

Passar o papel de dono, dono excluir outra pessoa, trocar a senha com a sessão aberta, baixar os dados antes, prazo para se arrepender, apagar cópias de segurança.

## Risk

**high:** apaga dados sem volta e mexe no login.

- **@Security:** limite somado ao do login, 422 no lugar de 401, ordem das travas, sessão e cookie depois de excluir, senha fora de log e armazenamento.
- **@Tester:** o passo 1 com tabela nova de propósito, para ver o teste falhar; os cinco casos do passo 6.
- **@Reviewer:** `attemptPassword` reaproveitado, não copiado; login igual ao de hoje, fora o caso da conta que sumiu.
- **@Designer:** não existe desenho do diálogo com o campo de senha. Ele segue o de bloquear; conferir pelas capturas, com o teclado do celular aberto.
- **@Documenter:** contrato, `backend/README.md` e o aviso de que cópias de segurança do banco podem durar algumas horas depois da exclusão.

**Desfazer:** reverter o PR. Conta excluída não volta.
