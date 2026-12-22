# Plan APAI-6 — API: criar conta e primeiro acesso

Spec: `specs/001-acesso-por-convite.md` · Branch: `feat/APAI-6-criar-conta`

## Goal
A API cria uma conta com e-mail e senha a partir de um convite válido, ou do código secreto do dono no primeiro acesso, e já deixa a pessoa logada.

## Success criteria
- [ ] C2 (parte da API): convite válido devolve o e-mail; criar a conta apaga o convite na mesma transação e abre a sessão.
- [ ] C3: convite usado, cancelado, trocado, vencido ou inventado recebe a mesma recusa e nenhuma conta é criada.
- [ ] C6: senha com 7 caracteres é recusada e a mensagem diz o mínimo; com 8, sem símbolo, é aceita.
- [ ] C20: sem dono, só o código da configuração cria a primeira conta, sempre com o e-mail da configuração. Com dono, o código não vale mais.
- [ ] Dois pedidos simultâneos com o mesmo convite, ou com o código do dono, criam uma conta só.
- [ ] ` Ana@X.com ` e `ana@x.com` são o mesmo e-mail.
- [ ] O login pelo Discord continua funcionando igual (ele só sai no APAI-11).
- [ ] Testes escritos antes e passando, com 80% ou mais das linhas mudadas cobertas.
- [ ] `backend/api/openapi.yaml`, `backend/README.md` e os dois `.env.example` atualizados.

## Files to read first
- `plans/APAI-1-tarefas.md` (T1 e "Decisões técnicas") e `adrs/0006-login-email-senha.md`
- `backend/internal/auth/`: `auth.go`, `session.go`, `login.go`, `harness_test.go`
- `backend/internal/request/request.go` e `backend/internal/problem/problem.go`
- `backend/internal/config/config.go` e `config_test.go`
- `backend/internal/app/app.go` e `app_test.go` (compara rotas com o contrato)
- `backend/internal/database/migrations/` e `queries/auth.sql`
- `backend/internal/interview/interview.go` (já trata erro do PostgreSQL com `pgconn.PgError`)

## Contrato

| Rota | Corpo | Sucesso | Recusas |
|---|---|---|---|
| `POST /v1/invites/check` | `convite` | 200 com `email` e `primeiro_acesso` | 410 `convite_invalido` |
| `POST /v1/accounts` | `convite`, `senha` | 201 com o mesmo corpo de `GET /v1/account`, mais o cookie de sessão | 410 `convite_invalido`, 422 `validacao_falhou` |

- As duas não exigem login, passam por `noStore` e `sameSite`, e documentam também 400, 403, 413 e 500, como as rotas atuais.
- `convite` é o que vem depois de `#convite/` no link: o token do convite ou o código do dono. Nunca vai no endereço.
- `primeiro_acesso` diz à tela qual texto mostrar (dono ou convidado). O e-mail enviado pelo navegador nunca é aceito: ele sai do convite ou da configuração.
- A recusa 410 não diz o motivo. Campo ausente ou de tipo errado é 422 com o nome do campo.

## Dados
Migração nova `00004_email_account_and_invite.sql`. As de 00001 a 00003 não mudam.
- **`account`:** `discord_id`, `username` e `display_name` deixam de ser obrigatórios. Entram `email` (único, pode ser nulo por enquanto), `password_hash`, `owner` (falso por padrão) e `blocked_at`.
- **Travas em `account`:** índice único parcial que permite um dono só; regra que exige `discord_id`, ou `email` junto com `password_hash`.
- **`invite`:** `id`, `email` único, `token_hash` único, `created_at`, `expires_at`. A linha só existe enquanto o convite está pendente.
- **Volta (Down):** desfaz tudo, mas falha de propósito se já houver conta sem Discord. Não apaga pessoas.

## Steps
1. **Banco.** Testes da migração: conta antiga do Discord continua válida, segundo dono é recusado, conta sem Discord e sem senha é recusada. Depois a migração, as consultas novas em `auth.sql` e a geração com sqlc.
2. **Conta sem Discord em `FindSession`.** Usar texto alternativo na consulta (`COALESCE` com tipo `text`), para `usuario` e `nome` caírem no e-mail e o código Go continuar recebendo texto, não ponteiro. `foto_url` fica nula. O contrato troca para `email` e `dono` só no APAI-7; aqui muda apenas a descrição dos campos.
3. **Senha**, em `internal/auth/password.go`: criar e conferir hash Argon2id.
   - Parâmetros iniciais: 19 MiB, 2 passadas, 1 linha, sal de 16 bytes, resultado de 32. Ficam escritos junto ao hash, para poder aumentar depois.
   - Mínimo de 8 e máximo de 256 caracteres, contados como caracteres e não bytes. Não cortar espaços nem trocar letras.
   - Dependência nova: `golang.org/x/crypto`.
4. **Configuração.** `DONO_EMAIL` e `DONO_CODIGO`, opcionais, mas só valem juntas.
   - O código tem 32 ou mais caracteres, só letras sem acento, números, `-` e `_`, para caber no link.
   - Com valor errado a API não sobe, e o erro cita a variável, nunca o valor.
   - Passar por `config.go`, `app.go` e `auth.Config`; incluir em `compose.yaml` e nos `.env.example` (vazias).
5. **Sessão.** Separar de `openSession` a parte que limpa as vencidas, encerra a sessão anterior deste navegador e cria a nova, para rodar dentro da transação da conta. O login do Discord usa a mesma parte. O prazo de 7 dias não muda aqui.
6. **Conferir convite.** Uma função decide se o valor é convite vivo ou código do dono:
   - convite: busca pelo hash, com `expires_at` no futuro pelo relógio do banco;
   - código do dono: só se estiver configurado e não houver dono, comparando os hashes em tempo constante.
7. **Criar conta**, nesta ordem:
   1. conferir o convite, antes de tudo: link morto não gasta cálculo de senha;
   2. conferir a senha: senha curta não gasta o convite;
   3. calcular o hash fora da transação;
   4. numa transação: apagar o convite devolvendo o e-mail (ou confirmar que não há dono), criar a conta, abrir a sessão;
   5. gravar o cookie só depois de a transação dar certo.
   - Convite que sumiu no meio e e-mail ou dono repetido (erro de unicidade) viram o mesmo 410, com tudo desfeito.
8. **E-mail.** Uma função só, que tira espaços das pontas e passa para minúsculas, usada no e-mail do dono e no do convite. O APAI-12 vai reutilizá-la.
9. **Contrato e documentação.** Rotas no `openapi.yaml`; no `backend/README.md`, as variáveis e o passo "Primeiro acesso": gerar o código (`openssl rand -hex 32`), pôr no `.env` e abrir `<portal>/#convite/<código>`. Avisar que a tela chega no APAI-10 e que, até lá, o teste é pelo Swagger em `/docs`.

### Testes que não podem faltar
- Convite: válido, vencido, usado duas vezes, inventado, vazio e campo ausente. Como convites só são criados no APAI-12, o teste insere a linha direto no banco. "Cancelado" e "trocado" são, no banco, linha apagada e hash substituído.
- Senha: 7, 8 e 257 caracteres; 8 com acento; espaço nas pontas preservado. Senha recusada mantém o convite válido.
- Dono: código certo, errado, sem configuração e depois de já haver dono. O e-mail salvo é o da configuração.
- Dois pedidos ao mesmo tempo, com convite e com código: um 201, um 410, uma conta, uma sessão.
- Falha no meio da transação: nem conta nem sessão, e o convite continua lá.
- Pedido vindo de outro site: 403. Navegador já logado: a sessão antiga dele acaba.
- Banco: nem o token nem a senha aparecem em texto. Log: nenhum pedido registra senha, convite, código ou e-mail.

### Como conferir
Na raiz: `docker compose up -d --wait database`. Em `backend/`: `go build ./...`, `go vet ./...`, `golangci-lint run ./...`, `go test -race -cover ./...` e `govulncheck`, como no `AGENTS.md`.

Neste computador não há compilador C, que o `-race` exige. Duas saídas, ainda não testadas:
- rodar os testes na imagem `golang:1.27.5`, na rede do Compose, com `TESTE_BANCO_URL` apontando para `database`;
- rodar o lint na imagem `golangci/golangci-lint:v2.16.0`.

Não trocar o comando por um sem `-race`: o teste de pedidos simultâneos depende dele.

## Out of scope
- Entrar com e-mail e senha, limite de tentativas, `email` e `dono` em `GET /v1/account` (APAI-7).
- Sessão de 30 dias (APAI-8), telas (APAI-10), tirar o Discord (APAI-11), gerar convite (APAI-12), bloquear (APAI-14; aqui só nasce a coluna).
- Lista de senhas comuns e renomear o módulo Go ou o app.

## Risk
high: login, senha, segredo de configuração e mudança no banco. Precisa do Security e do OK do usuário antes do merge.

- **Limite nestas rotas:** teto de cálculos de senha simultâneos por processo e bloqueio por origem após 10 recusas 410 em 15 minutos, com contador próprio. A contagem fica na memória de cada cópia da API, então é uma barreira extra, não a principal.
- **Código do dono fraco:** a API confere o tamanho, não se é aleatório. Por isso o README manda gerar, não inventar.
- **Voltar atrás:** a migração só acrescenta ou afrouxa, então a versão anterior da API continua funcionando com as contas do Discord. Uma conta de e-mail não funciona na versão anterior.
- **Se crescer demais para uma sessão:** entregar os passos 1 a 5 e parar para o PM dividir. Não juntar com o APAI-7.
