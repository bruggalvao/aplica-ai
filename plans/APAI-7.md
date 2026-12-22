# Plan APAI-7 — API: entrar e limite de tentativas

Spec: `specs/001-acesso-por-convite.md` · Quebra: T2 em `plans/APAI-1-tarefas.md` · Branch: `feat/APAI-7-entrar`

## Goal
Quem tem conta entra com e-mail e senha pela API, e 10 erros em 15 minutos no mesmo e-mail travam novas tentativas por 15 minutos, inclusive com muitos pedidos no mesmo instante.

## Success criteria
- [ ] **C7:** e-mail sem conta e senha errada recebem resposta idêntica (status, corpo e cabeçalhos, fora `Date`) e fazem o mesmo cálculo de senha.
- [ ] **C8:** o 10º erro em 15 minutos responde 401; a tentativa seguinte responde 429 com o tempo de espera, mesmo com a senha certa. Vale igual para e-mail sem conta.
- [ ] Com vários pedidos ao mesmo tempo, nunca mais de 10 senhas do mesmo e-mail são conferidas dentro da janela.
- [ ] O limite continua depois de reiniciar a API e vale entre duas cópias dela.
- [ ] No máximo 4 cálculos de senha ao mesmo tempo no processo, somando entrar e criar conta.
- [ ] `GET /v1/account` devolve `email` e `dono`; a conta do Discord continua funcionando.
- [ ] E-mail, senha e hash não aparecem nos logs. `login_failure` não guarda o e-mail aberto.
- [ ] Testes escritos antes do código e passando. `openapi.yaml`, `backend/README.md` e `AGENTS.md` atualizados.

## Files to read first
Tudo na `origin/main` (8aba998 ou mais nova). A pasta principal do projeto está atrasada.
- `backend/internal/auth/`: `auth.go`, `account.go`, `password.go`, `session.go`, `attempts.go`, `access.go`, `login.go` (`saveTimeout`).
- Testes no mesmo pacote: `harness_test.go`, `account_test.go`, `hashing_test.go`, `invite_limit_test.go`, `export_test.go`.
- `backend/internal/database/queries/auth.sql`, `migrations/00004_*.sql`, `migration_test.go`.
- `backend/internal/problem/problem.go`, `backend/internal/request/request.go`, `backend/api/openapi.yaml`.
- Desenho aprovado: `docs/visuals/APAI-1/5-banco-tecnico.mmd` e `4-entrar-e-bloquear.mmd`.

## Contrato
`POST /v1/auth/login`, corpo `{ "email", "senha" }`, sem sessão, atrás de `noStore` e `sameSite`.

| Resposta | Quando |
|---|---|
| 200, corpo `Conta` e cookie da sessão | E-mail e senha certos. Encerra a sessão que este navegador tinha |
| 400 / 413 | Corpo que não dá para ler / grande demais, como nas outras rotas |
| 401 `credenciais_invalidas` | "E-mail ou senha incorretos." (texto da tela aprovada). Não nomeia campo |
| 403 `origem_recusada` | Pedido vindo de outro site |
| 422 `validacao_falhou` | `email` ou `senha` ausente, vazio ou de outro tipo; e-mail com mais de 254 bytes ou com o caractere nulo (o PostgreSQL o recusa e viraria 500). Não conta como erro |
| 429 `muitas_tentativas`, `Retry-After` até 900 | E-mail travado: "Foram muitas tentativas. Espere 15 minutos para tentar de novo." |
| 429 `muitas_tentativas`, `Retry-After: 1` | As 4 vagas de cálculo ocupadas (`refuseBusy`, já existe). Não conta como erro |

- Tamanho da senha não é validado no login: senha curta ou longa segue o caminho normal e recebe 401. A senha é usada como foi digitada; o e-mail passa por `normalizeEmail`.
- `Conta` ganha dois campos obrigatórios: `email` (`string` ou nulo; nulo na conta que só tem Discord) e `dono` (`boolean`). `usuario` e `nome` ficam como estão até o APAI-10 e o APAI-11. O portal ignora os campos novos, então `frontend/src` não muda.
- Respostas novas em `components/responses`: `CredenciaisInvalidas` e `LimiteDoLogin` (descreva os dois casos de 429 e diga que o `Retry-After` os separa). Código novo na lista de `codigo` e em `problem.go`.

## Dados
Migração `00005_login_failure.sql`, só acrescenta:

- `login_failure`: `id bigint` identidade e chave, `email_hash bytea NOT NULL` (SHA-256 do e-mail normalizado), `failed_at timestamptz NOT NULL`.
- Índices em `email_hash` e em `failed_at`. Down: apaga a tabela.

Sem ligação com `account`: a linha existe também para e-mail sem conta.

## Como a tentativa funciona
A ordem é a parte de segurança desta task. Não troque.

1. Lê e valida o corpo.
2. **Pega uma vaga** em `a.hashing`. Sem vaga: `refuseBusy`. Vir antes da reserva garante que o "ocupado" não conta como erro e que uma rajada não prende conexões do banco. A vaga é solta logo depois da conferência da senha.
3. **Reserva a tentativa**, numa transação curta que termina ANTES do cálculo da senha:
   1. trava o e-mail com `pg_advisory_xact_lock` (número tirado dos 8 primeiros bytes de `email_hash`);
   2. em **outro comando**, conta as linhas do e-mail e vê há quanto tempo foi a mais nova. Precisa ser outro comando: no mesmo, a contagem usaria a foto do banco de antes da espera pela trava;
   3. se há 10 ou mais e a mais nova tem menos de 15 minutos: travado, nada é gravado, e o `Retry-After` é o que falta para a mais nova completar 15 minutos;
   4. senão, apaga as linhas do e-mail com 15 minutos ou mais e grava a desta tentativa.
4. **Busca a conta** pelo e-mail, só com `password_hash` preenchido.
5. **Confere a senha.** Sem conta, confere contra um hash de mentira com os mesmos parâmetros, e o resultado é sempre "não".
6. **Errou:** 401. A linha reservada já é o erro.
7. **Acertou:** numa transação com `saveTimeout`, trava o e-mail do mesmo jeito, apaga as linhas dele e chama `startSession`. O cookie só é gravado depois do commit.

Detalhes que evitam erro:
- **Hora:** use `clock_timestamp()` nestas consultas. `now()` é a hora do começo da transação, anterior à espera pela trava.
- **Números:** reuse `maxFailures`, `failureWindow` e `blockDuration` de `attempts.go`.
- **Por que as linhas passam de 15 minutos:** o bloqueio conta do 10º erro, então erros anteriores ainda são necessários até ele acabar. Tentar durante a espera não aumenta a espera.
- **Limpeza geral:** antes da transação da reserva, em comando separado, apague até 100 linhas com mais de 30 minutos, de qualquer e-mail, com `FOR UPDATE SKIP LOCKED`. Dentro da transação poderia travar dois pedidos entre si.
- **Falha da API** (500) depois da reserva: a tentativa continua contada. É de propósito: desfazer abriria um caminho para tentar sem contar.
- **Pedido cancelado pelo navegador:** a reserva já foi gravada, então cancelar não devolve a tentativa.

## Steps
Um teste que falha antes de cada passo. Um commit por passo.

1. **Tabela.** Migração e consultas em `auth.sql`; gerar com o sqlc. Teste em `migration_test.go`: com contas existentes, subir e descer a 00005 não muda nenhuma.
2. **`GET /v1/account` com `email` e `dono`.** `FindSession` devolve os dois; `accountResponse` ganha os campos. Uma função só monta a resposta de conta com e-mail, usada por `saveAccount` e pelo login. Testes: dono, convidado e Discord (`email` nulo, `dono` falso). O teste que compara a resposta de criar conta com a de `GET /v1/account` continua valendo.
3. **Conferir senha** em `password.go`: lê os parâmetros do texto guardado, recalcula e compara em tempo constante. Texto guardado malformado é erro (500), nunca "senha certa". Separe de `hashPassword` a montagem do texto, para o hash de mentira sair das mesmas constantes, sem calcular nada ao subir a API. Testes: certa, errada, com espaços, com acento, parâmetros diferentes dos atuais, textos malformados.
4. **Rota, sem limite ainda,** em `password_login.go` (o `login.go` é do Discord e sai no APAI-11). Testes: entra e o corpo é igual ao de `GET /v1/account`; ` Ana@X.com ` entra; sessão anterior do navegador acaba e a de outro aparelho continua; 401 idêntico nos dois casos; 422, 400, 413 e outro site; `Cache-Control: no-store`; nada sensível no log.
5. **Mesmo custo (C7).** Deixe a conferência trocável como `a.hash` já é (`export_test.go`) e prove que e-mail sem conta também a chama uma vez, com os mesmos parâmetros. Não meça tempo em teste: falha à toa.
6. **Limite (C8).** Testes, com e sem conta:
   - 10 erros dão 401; o 11º, com a senha certa, dá 429 com `Retry-After` entre 890 e 900 e sem cookie;
   - 9 erros e um acerto zeram a contagem;
   - erros espalhados: 9 há 14 minutos e 1 agora travam por 15 minutos, não por 1; 9 há 16 minutos não contam;
   - travado há 15 minutos: volta a entrar. Mude `failed_at` no banco, sem esperar de verdade;
   - o bloqueio de um e-mail não atinge outro, nem quem já está logado, nem o Discord e o convite;
   - 422, 403 de outro site e "ocupado" não contam;
   - outra instância de `auth.New` no mesmo banco continua travada.
7. **Ao mesmo tempo.**
   - 300 pedidos errados juntos para um e-mail: no máximo 10 conferências e no máximo 10 linhas; os outros recebem 429.
   - Com 9 erros já gravados, 8 pedidos juntos divididos em duas instâncias (4 vagas cada): exatamente 1 conferência. Repita com 20 e-mails, para a falta da trava aparecer sempre. Confirme que o teste falha sem a trava e registre isso no PR.
   - Criar conta e entrar dividem as mesmas 4 vagas: com 4 cálculos presos, o login recebe "ocupado" e não grava linha.
8. **Documentos.**
   - `backend/README.md`: entrar com e-mail e senha pelo Swagger (tire a frase de que o login não existe) e a seção "Bloqueio por tentativas": por e-mail, no banco, reiniciar não zera.
   - `AGENTS.md`, linha Install: `npm ci` (`frontend/`, `apply_automation/`); `npx playwright install chromium` (`frontend/`, once, for the screen tests); Go modules download on build (`backend/`). Autorizado pelo Project Manager.
9. **Conferência final.** Os comandos do `AGENTS.md` para `backend/`, com `-race`, em banco de teste próprio (`TESTE_BANCO_URL`). Liste no PR o que rodou e o que não rodou.

Simplificação permitida: `limitAttempts` e `refuseBusy` já escrevem um 429 com `Retry-After`. Extraia uma função pequena para os três usos. Sem camadas novas além disso.

## Out of scope
- Limite por endereço de internet no login: só depois do APAI-17 (T12).
- Conta bloqueada e `acesso_bloqueado`: APAI-14. Hoje ninguém consegue bloquear, então `blocked_at` está sempre vazio.
- Sessão de 30 dias (APAI-8), telas (APAI-10), tirar o Discord (APAI-11), nova senha (APAI-15).
- Refazer o hash com parâmetros novos ao entrar, fila de espera para as vagas, qualquer mudança em `frontend/src`.
- Publicar, mexer no FastApply ou nos containers `fastapply-*`.

## Risk
high (`risk:high`: login, banco e dado pessoal). Para a Segurança conferir:

| Ponto | Posição |
|---|---|
| Quem sabe o e-mail de alguém trava o login dele por 15 minutos | Já aceito na quebra em tarefas; quem está logado continua |
| Sem limite por endereço, uma origem pode tentar poucas senhas em muitos e-mails, ou ocupar as 4 vagas e deixar o login respondendo "ocupado" | Vale até o APAI-17, que vem antes de publicar. O teto protege a memória, não a disponibilidade |
| O hash do e-mail pode ser descoberto por quem testar e-mails conhecidos | Só com acesso ao banco. A linha dura pouco: sai na primeira tentativa de login feita depois de 30 minutos, ou antes se o mesmo e-mail tentar |
| O número da trava usa 8 bytes do hash | Dois e-mails com o mesmo número só esperariam um pelo outro; a contagem usa o hash inteiro |
