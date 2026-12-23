# Plan APAI-11 — Tirar o Discord

Spec: `specs/001-acesso-por-convite.md` (C21) · Tarefas: `plans/APAI-1-tarefas.md` (T6) · ADR: `adrs/0006-login-email-senha.md` · Jira: [APAI-11](https://projectsbgg.atlassian.net/browse/APAI-11) · Branch: `feat/APAI-11-tirar-discord` · Base: `origin/main` em `f4604c3` · `risk:high`

Depende da APAI-10 e da APAI-12, as duas já na `main`.

## 🔴 Antes de tudo: esta migração apaga dados

A API roda as migrações sozinha quando abre o banco, e `backend/.env.example` aponta para a porta 5432, que nesta máquina é o banco do FastApply. **Subir esta branch contra a 5432 apaga as contas do FastApply e tudo que é delas.**

- Nunca rode a API nem os testes desta branch contra a 5432. Use um Postgres só desta tarefa, em outra porta, e confira o endereço antes de cada comando que abre o banco.
- Não rode nada contra o Neon. Não abra nem mostre `.env.local`.
- Achou dado que não é de teste? Pare e devolva a `@PM`.

## Goal

Só se entra com e-mail e senha. Nenhuma tela, rota, configuração ou coluna do Discord existe mais, e toda conta tem e-mail e senha.

## Success criteria

- [ ] C21: nenhuma tela ou rota cita o Discord. `/v1/auth/discord`, a volta dela e `/v1/dev/discord` respondem 404.
- [ ] A migração `00006` apaga as contas sem e-mail e os dados delas, e não toca em mais nada.
- [ ] `email` e `password_hash` são obrigatórios no banco.
- [ ] O convite e `DONO_EMAIL` recusam caractere invisível ou parecido.
- [ ] As suítes de `application` e `interview` têm os mesmos testes e as mesmas conferências; só o `harness_test.go` de cada uma muda.
- [ ] `git grep -il discord` só acha: migrações `00001`, `00004` e `00006`; `migration_test.go`; o teste dos 404 em `app_test.go`; as conferências de `acesso.test.tsx`; `docs/`, `specs/`, `.specs/`, `adrs/` e `plans/`.
- [ ] As cinco verificações verdes. `openapi.yaml`, READMEs e código gerado em dia.
- [ ] O PR traz a conferência de que só existe dado de teste e a lista de testes removidos (passo 9).

## Files to read first

- `backend/internal/auth/`: todos, inclusive os testes. `backend/internal/config/`, `backend/internal/app/`, `backend/cmd/api/main.go`.
- `backend/internal/database/`: migrações, `queries/auth.sql`, `migration_test.go`, `explain_test.go`, `interview_explain_test.go`.
- `backend/internal/application/harness_test.go`, `backend/internal/interview/harness_test.go`.
- `backend/api/openapi.yaml`, `backend/README.md`, `README.md`, `compose.yaml`, os dois `.env.example`.
- `frontend/src/componentes/`: `MenuConta.tsx`, `Barra.tsx`, `Topo.tsx`, `ui/Avatar.tsx`. `frontend/src/telas/`: `Convite.tsx`, `Perfil.tsx`.

## Contratos

**`Conta`** (resposta de criar conta, entrar e `GET /v1/account`):

```json
{ "id": "…", "email": "ana@exemplo.com", "dono": false, "criada_em": "…" }
```

Os quatro campos são obrigatórios e nenhum é nulo. Saem `usuario`, `nome` e `foto_url`: só existiam por causa do Discord, e numa conta por e-mail repetiam o e-mail ou vinham nulos. O portal é o único cliente e muda junto.

**Migração `00006_drop_discord.sql`**

- **Up**, numa transação só, nesta ordem:
  1. `DELETE FROM account WHERE email IS NULL;` Sessões, candidaturas, etapas e entrevistas vão junto pelo `ON DELETE CASCADE`.
  2. Sai a regra `account_can_log_in`.
  3. Saem `discord_id`, `username`, `display_name` e `avatar`.
  4. `email` e `password_hash` viram `NOT NULL`.
- Conta com e-mail e sem senha não nasce pelo app. Se existir, a migração falha e desfaz tudo. Não apague por conta própria: o card só autoriza apagar conta sem e-mail.
- **Down:** devolve as quatro colunas vazias (`discord_id` único), tira os `NOT NULL` e recria `account_can_log_in`. Quem foi apagado não volta: escreva isso no comentário.
- As migrações `00001` a `00005` não mudam.

**Regra de e-mail**, uma função só, usada pelo convite e por `DONO_EMAIL`: a regra de hoje mais "só caractere visível de ASCII" (de `!` a `~`).

- **Confira antes de passar para minúsculas.** `strings.ToLower` transforma o sinal Kelvin (U+212A) num `k` comum; conferindo depois, o parecido passa.
- Os espaços comuns das pontas continuam aceitos. Um invisível na ponta, como o U+00A0, é recusado: `strings.TrimSpace` tira esse caractere, então a conferência não pode vir só depois dele.
- A mensagem continua "Este e-mail não é válido.". Vazio continua "Escreva o e-mail da pessoa.".
- O login não muda: um e-mail assim só recebe "E-mail ou senha incorretos.".
- Parecidos dentro do próprio ASCII (`l` e `I`, `0` e `O`) continuam passando. O dono lê o endereço antes de mandar o link.

## Steps

Teste primeiro em cada passo.

1. **Regra de e-mail.** Casos novos em `TestInviteNeedsAValidEmail` e no teste das variáveis do dono em `config_test.go`:
   - recusa: espaço de largura zero (U+200B), hífen invisível (U+00AD), "а" cirílico, sinal Kelvin, letra com acento, U+00A0 no meio e na ponta, caractere de controle;
   - aceita: `Ana.Silva+vagas@Exemplo.com` com espaços comuns nas pontas.
   - Verificar: nenhum convite é salvo na recusa. Comente a tirada para minúsculas antes da conferência e veja o caso do Kelvin falhar.

2. **Harness por e-mail e senha.** Antes de tirar código, troque o `login` de `auth`, `application` e `interview`.
   - Em `application` e `interview`, `login(t, "maria")` mantém a assinatura. Na primeira vez cria a conta por convite (linha em `invite` e `POST /v1/accounts`); se a pessoa já existe, usa `POST /v1/auth/login`.
   - A senha custa CPU de propósito e só quatro contas rodam por vez. Não baixe esse custo no código de produção. Se a suíte `-race` ficar perto do limite de 10 minutos do CI, avise `@Architect` antes de mexer.
   - Verificar: as duas suítes passam com o Discord ainda lá, com o mesmo número de testes de antes (`go test -list . ./internal/application ./internal/interview`, antes e depois).

3. **Testes de `auth` que ficam.** Passe para e-mail e senha os que só usavam o Discord como porta:
   - sessão de 30 dias, só o hash no banco, trocar de sessão no mesmo navegador, navegador com nome estranho, rota protegida sem sessão;
   - `TestLogsNeverHoldSecrets`: o cookie e a senha não aparecem no log, nem quando o banco cai e a resposta é 500;
   - `TestInviteBlockAndLoginBlockDoNotTouchEachOther`: IP bloqueado nos convites ainda entra com senha, e e-mail bloqueado no login ainda abre um convite;
   - `access_test.go`, `session_renewal_test.go` e os demais que usam `maria` e `joao`.
   - Nas consultas de `explain_test.go` e `interview_explain_test.go`, as contas passam a ter e-mail e senha, com os mesmos volumes e as mesmas conferências.

4. **Migração.** Testes a partir da versão 5, no padrão de `migration_test.go`:
   - conta só de Discord com sessão, candidatura, etapa e entrevista: some tudo;
   - conta por e-mail com os mesmos dados, convite pendente e bloqueio de login: linhas idênticas antes e depois;
   - conta com Discord **e** e-mail com senha: fica, com tudo que é dela;
   - conta com e-mail e sem senha: a migração falha e nada muda, nem as contas só de Discord;
   - banco vazio: passa;
   - depois dela, conta sem e-mail ou sem senha é recusada (23502);
   - volta para a 5: as contas por e-mail continuam, e a conta no formato antigo é aceita de novo.
   - Os testes antigos param na versão deles e não mudam.

5. **Consultas.** Em `queries/auth.sql` sai `SaveAccount`. `FindSession` devolve só o que `Conta` usa. Saem os `IS NOT NULL`, os `::text` e o `COALESCE` que perderam o motivo. Gere de novo com o sqlc.

6. **API.** Primeiro o teste dos três 404. Depois sai:
   - o pacote `internal/discord`, as rotas, a volta, `Provider`, `CallbackPath`, os motivos de recusa e o cookie `state`;
   - em `config`: `DISCORD_*`, `API_EM_CONTAINER` e `IsLocalHost`, que só serviam ao Discord falso. Em `app` e `main.go`: `localOnly` e o aviso;
   - `attempts.succeed` e o que mais ficar sem uso. **O bloqueio por IP dos convites fica.**
   - `saveTimeout` está em `login.go` e outros três arquivos usam: mude de lugar antes de apagar.
   - `API_AMBIENTE`, `API_URL_PUBLICA` e `PORTAL_URL` ficam.
   - No `openapi.yaml`: as duas rotas, a resposta `MuitasTentativas` e o cabeçalho `Location`, que só elas usam, e o novo `Conta`.
   - `go mod tidy`. Um `.env` antigo com `DISCORD_*` continua funcionando: a API ignora o que sobra.

7. **Portal.**
   - `usePessoa` usa `conta?.email || nomePerfil`. Saem `usuario` e `foto`, as linhas que mostravam os dois em `MenuConta.tsx` e `Barra.tsx`, e a propriedade `foto` do `Avatar`, que fica sem uso.
   - `Convite.tsx` usa `conta.email`. Os dados de exemplo dos testes seguem o novo `Conta`.
   - Em `vite.config.ts` muda só o comentário. `changeOrigin: false` fica: a API compara o endereço com a origem do pedido.
   - Verificar: menu, lateral, topo e Perfil iguais aos de hoje para uma conta por e-mail. Se algo mudar à vista, chame `@Designer`; se não, não precisa.

8. **Textos e configuração.**
   - `compose.yaml` e os dois `.env.example`: sem `DISCORD_*` e sem `API_EM_CONTAINER`.
   - `backend/README.md`: a frase da abertura; "Entrar" (agora por e-mail e senha); a seção "Entrar com o Discord de verdade", com a conferência de membro; as linhas da tabela e o parágrafo depois dela; "Bloqueio por tentativas"; a pasta `internal/discord/`; em Logs, "Login recusado registra só o motivo", que só valia para o Discord.
   - `README.md`: revise os passos de login. No aviso de "API fora do Docker", diga que apontar para o banco do FastApply agora **apaga as contas e os dados dele**, não só altera tabelas. Ponha o mesmo aviso, em uma linha, junto do endereço do banco em `backend/.env.example`.
   - Copie de `C:\personal-projects\aplica-ai\plans\` para o PR: `APAI-11.md` e `APAI-12.md` (só a linha `Spec:` muda). Não altere os originais.

9. **PR.** No texto:
   - **Dados:** nada publicado; o Neon está vazio segundo `@PM` (não conferido por conexão); nenhum volume `aplicaai*` no Docker desta máquina (confira de novo com `docker volume ls`).
   - **Testes removidos:** nome, motivo e onde a mesma proteção continua coberta. Só sai teste que cobre apenas o Discord: o pacote dele, os motivos de recusa da volta, o `state`, o perfil atualizado, o Discord falso e as variáveis dele, a contagem por IP daquele login.
   - Antes de tirar `block_test.go`, confirme em `login_limit_test.go` que quem já está logado continua usando durante o bloqueio e que falha do servidor não conta como tentativa. O que faltar, converta em vez de apagar.

## Out of scope

- O link para o portal do FastApply no README (APAI-20) e o nome FastApply em mensagens, telas, módulo Go e banco.
- Limite por IP no login com senha, telas de convidados (APAI-13), bloquear (APAI-14), nova senha (APAI-15).
- Migrações antigas, `.specs/`, ADRs, `docs/`.
- `C:\personal-projects\FastApply` e os containers e volumes `fastapply-*`.

## Risk

**high**: apaga dados, muda o login e quebra o contrato de `Conta`.

- **Volta atrás:** reverter o PR não basta, porque o banco já está na versão 6. Rode antes a volta da migração. As contas só de Discord não voltam, o que é o pedido. Como nada está publicado, só há dado de teste em jogo.
- **Para `@Security`:** a migração só apaga conta sem e-mail; nenhuma rota cria conta ou sessão sem senha ou convite; o e-mail parecido é recusado antes das minúsculas; o bloqueio dos convites por IP continua. A trava de "só nesta máquina" sai junto com o Discord falso, que era o que ela protegia.
- **Para `@Tester`:** o cookie de uma conta apagada recebe 401, não 500; dono e convidado entram pelo link e depois por e-mail e senha; os três endereços do Discord dão 404; `application` e `interview` com o mesmo número de testes.
- **Para `@Documenter`:** ninguém que siga os READMEs pode acabar com esta API ligada no banco do FastApply.
