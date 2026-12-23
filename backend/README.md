# API do AplicaAi

API em Go que guarda os dados e vai ligar o portal e o robô.

Hoje ela cria contas com e-mail e senha a partir de um convite, entra com essa senha e guarda as candidaturas e as entrevistas de cada pessoa. O dono também gera, lista e cancela os convites. O login pelo Discord continua na API até a APAI-11, mas o portal não o usa mais. O portal ainda mostra candidaturas de exemplo.

## Rodar

O jeito mais simples é subir tudo com Docker, pela raiz do repositório: veja [Tudo com Docker](../README.md#tudo-com-docker). O passo a passo abaixo roda a API direto na sua máquina.

Precisa do [Go](https://go.dev/dl/) e do [Docker](https://www.docker.com/products/docker-desktop/), que sobe o banco. A versão do Go está no `go.mod`, e o próprio Go baixa a certa se a sua for outra.

Só na primeira vez, crie a configuração:

```sh
cd backend
cp .env.example .env
```

Depois, suba o banco pela raiz do repositório e a API em `backend/`:

```sh
docker compose up -d --wait database
cd backend
go run ./cmd/api
```

As tabelas são criadas sozinhas. Para conferir, abra http://localhost:8080/healthz: a resposta é `{"status":"ok"}`. Para parar a API, aperte `Ctrl+C`: ela termina os pedidos em andamento antes de sair.

> Use sempre `localhost`, e não `127.0.0.1`: o cookie do login só vale no endereço em que ele começou.

### Entrar

1. Abra http://localhost:8080/v1/auth/discord.
2. Escolha uma pessoa na página do **Discord de mentira**. Ele vem ligado no `.env.example`, para ninguém precisar de credencial.
3. Você volta para o endereço do portal. Se o portal não estiver no ar, o navegador mostra um erro, mas o login já valeu.
4. Abra http://localhost:8080/v1/account e veja a conta.

### Primeiro acesso

Serve para criar a conta do dono, a primeira do portal, sem convite.

1. Gere um código de pelo menos 32 caracteres, só com letras sem acento, números, `-` e `_`:

   ```sh
   openssl rand -hex 32
   ```

2. No `.env`, preencha `DONO_EMAIL` com o seu e-mail e `DONO_CODIGO` com o código. Com o Docker da raiz, é o `.env` da raiz; rodando direto, é o `backend/.env`.
3. Suba a API e abra `<endereço do portal>/#convite/<código>`.
4. Com a conta criada, apague `DONO_CODIGO` e `DONO_EMAIL` da configuração (o `.env` ou as variáveis do servidor) e reinicie a API. Apague os dois: com um só, ela não sobe. O código não vale enquanto o dono existe, mas, se essa conta for apagada, um código que ficou na configuração volta a valer.

O endereço abre a tela **Criar conta**, já com o seu e-mail. A senha precisa ter de 8 a 256 caracteres.

A criação da conta já entra. A sessão acaba depois de 30 dias sem uso: cada uso renova o prazo. Para entrar de novo depois, use o e-mail e a senha na tela **Entrar**.

### Ver as rotas

Com a API no ar, abra http://localhost:8080/docs. É o Swagger, com todas as rotas, respostas e erros. Depois de entrar, dá para testar as rotas ali mesmo. O contrato puro fica em http://localhost:8080/openapi.yaml.

### Convidar alguém

Só o dono convida, e a tela para isso ainda não existe. Até lá, use o Swagger:

1. Em http://localhost:8080/docs, entre com a conta do dono em `POST /v1/auth/login` (**Try it out**).
2. Em `POST /v1/invites`, envie o e-mail da pessoa: `{"email": "ana@exemplo.com"}`.
3. Copie o `link` da resposta e mande para a pessoa. Ele vale 24 horas, uma vez só, e **aparece só ali**: o banco guarda apenas o hash do código.

Se o link se perder, gere outro para o mesmo e-mail: o anterior para de valer. `GET /v1/guests` mostra quem já entrou e os convites pendentes, e `DELETE /v1/invites/{id}` cancela um. O link aponta para o endereço do `PORTAL_URL`.

### Usar as candidaturas e as entrevistas

Duas regras evitam perder dados. Quem chama a API precisa seguir as duas, nas candidaturas e nas entrevistas:

- **Ao criar**, mande o cabeçalho `Idempotency-Key` com um código único por envio, como um UUID. Se a resposta não chegar, repita com o mesmo código e os mesmos dados: a API devolve o que já existe, sem criar outro.
- **Ao mudar**, mande a `atualizadaEm` que está na tela: na candidatura, ao mudar etapa ou notas; na entrevista, ao remarcar ou cancelar. Se a resposta for 409, ela mudou em outro lugar: busque de novo antes de repetir.

Uma entrevista guarda o `inicio` como instante, em milissegundos, e o `fuso` em que a pessoa marcou, com nome IANA, como `America/Sao_Paulo`. A consulta por período traz as entrevistas que tocam o período, sem as canceladas.

### Entrar com o Discord de verdade

1. Em https://discord.com/developers/applications, crie um aplicativo.
2. Em **OAuth2 > Redirects**, adicione `http://localhost:8080/v1/auth/discord/callback`.
3. No `.env`, mude `DISCORD_FALSO` para `false` e preencha `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET`.

Só entra quem é membro do servidor em `DISCORD_SERVIDOR_ID`. Não precisa de bot. Quem hospeda a própria cópia usa o ID do próprio servidor.

## Configuração

A API lê variáveis de ambiente. O arquivo `.env` é só uma ajuda para desenvolver, e a variável do ambiente sempre vence. Nunca suba o `.env`.

| Variável | Obrigatória | Para que serve |
|---|---|---|
| `API_ENDERECO` | Sim | Endereço e porta em que a API escuta, como `127.0.0.1:8080` |
| `API_NIVEL_LOG` | Não | `debug`, `info`, `warn` ou `error`. O padrão é `info` |
| `API_AMBIENTE` | Não | `desenvolvimento` ou `producao`. O padrão é `producao` |
| `API_URL_PUBLICA` | Sim | Endereço da API visto pelo navegador, sem caminho |
| `PORTAL_URL` | Sim | Endereço do portal, para onde a pessoa volta depois do login |
| `BANCO_URL` | Sim | Endereço do PostgreSQL 18 ou mais novo |
| `API_PROXIES` | Em produção | Quantos servidores nossos repassam o pedido até a API e acrescentam o IP no `X-Forwarded-For`. Sem nenhum, `0` |
| `DISCORD_FALSO` | Não | `true` liga o Discord de mentira. Só funciona em desenvolvimento e em `localhost` |
| `API_EM_CONTAINER` | Não | `true` deixa o Discord de mentira escutar em `0.0.0.0`, dentro do container. Só o `compose.yaml` da raiz usa, e ele abre a porta só em `127.0.0.1` |
| `DISCORD_CLIENT_ID` | Sem o Discord de mentira | Identificação do aplicativo no Discord |
| `DISCORD_CLIENT_SECRET` | Sem o Discord de mentira | Segredo do aplicativo |
| `DISCORD_SERVIDOR_ID` | Sem o Discord de mentira | Servidor de que a pessoa precisa ser membro |
| `DONO_EMAIL` | Com `DONO_CODIGO` | E-mail da conta do dono, usado no primeiro acesso |
| `DONO_CODIGO` | Com `DONO_EMAIL` | Código secreto do primeiro acesso, com 32 caracteres ou mais: letras sem acento, números, `-` e `_` |

Se algo faltar ou estiver errado, a API não sobe e diz qual variável arrumar.

`API_URL_PUBLICA` e `PORTAL_URL` precisam ter o mesmo nome de host. Em produção, precisam ser o mesmo endereço `https`: a hospedagem do portal repassa `/v1` para a API, e o endereço cadastrado no Discord é o do portal.

### Bloqueio por tentativas

Dez logins recusados do mesmo IP em 15 minutos bloqueiam novas tentativas dele por 15 minutos. Contam código recusado pelo Discord e pessoa fora da comunidade. Quem já está logado continua usando. A contagem fica na memória: reiniciar a API zera.

Entrar com e-mail e senha conta por e-mail, e não por IP: dez senhas erradas em 15 minutos bloqueiam aquele e-mail por 15 minutos, tenha ele conta ou não, mesmo com a senha certa. A senha certa, antes do bloqueio, zera a contagem. Essa contagem fica no banco: reiniciar a API não zera, e vale em todas as instâncias. O banco guarda um resumo (hash) do e-mail, nunca o e-mail. Ainda não há limite por IP nessa rota.

Conferir convite e criar conta têm um contador próprio, somado entre as duas rotas, com os mesmos números, também na memória: dez links recusados bloqueiam o IP nas duas, mesmo com um link que vale. Usar um link válido não zera a contagem. As contagens na memória, esta e a do Discord, são de cada instância: com mais de uma cópia da API rodando, cada uma conta a sua. Também há um teto de 4 senhas sendo calculadas ao mesmo tempo em cada instância da API, somando criar conta e entrar; quem passa dele recebe 429 e pode repetir o pedido em seguida.

**Antes de publicar**, confira duas coisas:

- **`API_PROXIES` certa.** Com um número menor que o real, todo mundo divide o mesmo limite, e uma pessoa bloqueia as outras.
- **Sem acesso direto à API por fora do portal.** Por ele, dá para inventar o `X-Forwarded-For` e escapar do bloqueio.

## Pastas

| Pasta | O que vai nela |
|---|---|
| `api/` | O contrato OpenAPI e a conferência dele nos testes |
| `cmd/api/` | O começo do programa: lê a configuração e liga as peças |
| `internal/app/` | Monta as rotas a partir da configuração |
| `internal/application/` | Candidaturas: criar, listar, mudar de etapa, anotar e arquivar |
| `internal/auth/` | Contas por convite, login, sessões e a proteção das rotas |
| `internal/config/` | Leitura e conferência das variáveis de ambiente |
| `internal/database/` | Conexão, migrações e consultas do PostgreSQL |
| `internal/discord/` | Conversa com o Discord, e o Discord de mentira |
| `internal/interview/` | Entrevistas: marcar, remarcar, cancelar e consultar por período |
| `internal/docs/` | A página do Swagger e o contrato publicado |
| `internal/problem/` | Formato único de erro, o da RFC 9457 |
| `internal/request/` | O que todo assunto repete: ler o corpo e a consulta, recusar e responder |
| `internal/servidor/` | Servidor HTTP, rotas e registro dos pedidos |

Cada assunto novo ganha a própria pasta em `internal/`, com os testes ao lado do código. Código novo e rotas são em inglês. Campos do JSON e mensagens para as pessoas são em português.

### Mudar o banco

1. Crie uma migração nova em `internal/database/migrations/`, com o próximo número. Nunca mude uma que já está na `main`.
2. Escreva a consulta em `internal/database/queries/*.sql`.
3. Gere o código Go com o [sqlc](https://sqlc.dev/). Os arquivos `.go` dessa pasta são gerados: não mude na mão.

```sh
docker run --rm -v "$(pwd):/src" -w /src sqlc/sqlc:1.31.1 generate
```

### Mudar uma rota

Mude junto o `api/openapi.yaml`. Um teste falha se uma rota ou uma resposta não estiver nele.

## Verificações

Os testes usam um PostgreSQL de verdade: deixe o `docker compose up -d --wait database` da raiz rodando. Cada teste cria e apaga o próprio banco, sem mexer nos seus dados. Para usar outro servidor, defina `TESTE_BANCO_URL`.

Instale o [golangci-lint v2.16.0](https://github.com/golangci/golangci-lint/releases/tag/v2.16.0), a mesma versão usada no GitHub. O detector de corrida exige CGO habilitado e um compilador C. Rode os comandos em `backend/`.

| Comando | Faz |
|---|---|
| `go build ./...` | Compila e confere os tipos |
| `go vet ./...` | Procura erros comuns |
| `golangci-lint run ./...` | Confere erros ignorados e o estilo com gofumpt e goimports |
| `golangci-lint fmt ./...` | Corrige a formatação e organiza os imports |
| `go test -race -cover ./...` | Detecta corridas de dados e mostra a cobertura por pacote |
| `go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...` | Procura vulnerabilidades conhecidas |

Dois testes guardam o desempenho das consultas de candidaturas e de entrevistas com 40.000 linhas: `go test -v -run 'Indexes|PeriodReads' ./internal/database/queries`. Eles falham se uma consulta voltar a ler a tabela inteira.

O GitHub roda as verificações sem alterar arquivos em todo push na `main` e em todo PR.

## Logs

Saem em JSON, uma linha por evento. O registro de cada pedido guarda o modelo da rota, e não o endereço completo, para nenhum dado pessoal ou token parar no log. Login recusado registra só o motivo.
