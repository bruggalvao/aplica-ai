# API do AplicaAi

API em Go que guarda os dados e vai ligar o portal e o robô.

Hoje ela cria contas com e-mail e senha a partir de um convite, entra com essa senha e guarda as candidaturas, as entrevistas, o perfil e as marcas nas vagas de cada pessoa. O dono também gera, lista e cancela os convites, e gera o link para um convidado criar uma senha nova.

## Rodar

O jeito mais simples é subir tudo com Docker, pela raiz do repositório: veja [Tudo com Docker](../README.md#tudo-com-docker). O passo a passo abaixo roda a API direto na sua máquina.

Precisa do [Go](https://go.dev/dl/) e do [Docker](https://www.docker.com/products/docker-desktop/), que sobe o banco. A versão do Go está no `go.mod`, e o próprio Go baixa a certa se a sua for outra.

Só na primeira vez, crie a configuração:

```sh
cd backend
cp .env.example .env
```

> [!CAUTION]
> **Usa o FastApply neste computador? Não rode esta API na porta 5432.** Ela ligaria no banco dele e **apagaria as contas sem e-mail, com todos os dados delas**. Os exemplos já vêm com a porta 5433, mas um `.env` antigo ainda aponta para a 5432. Antes de subir o banco, confira:
>
> 1. No `.env` da raiz, `BANCO_PORTA=5433`. Se esse arquivo ainda não existe, crie com `cp .env.example .env`, na raiz.
> 2. No `backend/.env`, a porta em `BANCO_URL` é 5433.
>
> Se o comando do banco falhar, não rode a API. Para os testes e para ter os dois ligados ao mesmo tempo, veja [Ligado junto com o FastApply](../README.md#ligado-junto-com-o-fastapply).

Depois, suba o banco pela raiz do repositório e a API em `backend/`:

```sh
docker compose up -d --wait database
cd backend
go run ./cmd/api
```

Em desenvolvimento, as tabelas são criadas sozinhas. Para conferir, abra http://localhost:8080/healthz: a resposta é `{"status":"ok"}`. Para parar a API, aperte `Ctrl+C`: ela termina os pedidos em andamento antes de sair.

> Use sempre `localhost`, e não `127.0.0.1`: o cookie do login só vale no endereço em que ele começou.

### Entrar

Só entra quem tem conta, com e-mail e senha. A do dono nasce no [primeiro acesso](#primeiro-acesso), e as outras, por [convite](#convidar-alguém).

1. Em http://localhost:8080/docs, use `POST /v1/auth/login` (**Try it out**) com o e-mail e a senha. Com o portal no ar, a tela **Entrar** faz o mesmo.
2. Abra http://localhost:8080/v1/account e veja a conta.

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

### Perdi a senha do dono

A conta do dono não tem link gerado no portal. Ela usa um código de emergência, que só quem mexe no servidor consegue configurar. **Esse código é uma senha:** não mande em conversa, não tire print e não coloque em commit.

1. Gere um código **novo**, do mesmo jeito do primeiro acesso, diferente do `DONO_CODIGO`:

   ```sh
   openssl rand -hex 32
   ```

2. Preencha `DONO_CODIGO_SENHA` com ele (no `.env` ou nas variáveis do servidor) e reinicie a API. Na Vercel, faça um novo deploy. A API avisa no log que o código está ligado.
3. Abra `<endereço do portal>/#nova-senha/<código>` e crie a senha. Depois, entre com ela.
4. Apague `DONO_CODIGO_SENHA` e reinicie a API.

A troca encerra todas as sessões do dono. O código usado não funciona de novo, mesmo depois de reiniciar, mas a API só lembra do último: **nunca coloque um código antigo de volta**, porque ele voltaria a funcionar. Enquanto não for usado, o código não tem prazo. Sem a variável, esse caminho não existe.

### Ver as rotas

Com a API no ar, abra http://localhost:8080/docs. É o Swagger, com todas as rotas, respostas e erros. Depois de entrar, dá para testar as rotas ali mesmo. O contrato puro fica em http://localhost:8080/openapi.yaml.

### Convidar alguém

Só o dono convida. No portal, entre com a conta do dono e abra **Convidados** (no menu ao lado ou, no celular, na aba de baixo). Sem o portal, dá para usar o Swagger:

1. Em http://localhost:8080/docs, entre com a conta do dono em `POST /v1/auth/login` (**Try it out**).
2. Em `POST /v1/invites`, envie o e-mail da pessoa: `{"email": "ana@exemplo.com"}`.
3. Copie o `link` da resposta e mande para a pessoa. Ele vale 24 horas, uma vez só, e **aparece só ali**: o banco guarda apenas o hash do código.

Se o link se perder, gere outro para o mesmo e-mail: o anterior para de valer. `GET /v1/guests` mostra quem já entrou e os convites pendentes, e `DELETE /v1/invites/{id}` cancela um. O link aponta para o endereço do `PORTAL_URL`.

Se um convidado esquecer a senha, o dono gera um link em **Convidados** e manda à pessoa: a API não envia e-mail. Sem o portal, o `id` da pessoa está em `GET /v1/guests`, e o link sai de `POST /v1/guests/{id}/password-reset`. O link vale 1 hora, uma vez só, aparece só na hora, e um novo acaba com o anterior. A troca encerra todas as sessões da pessoa, que entra de novo com a senha nova. Bloquear a pessoa apaga o link.

Para tirar o acesso de alguém, o dono toca em **Bloquear** na linha da pessoa, em **Convidados** (na API, `PUT /v1/guests/{id}/block`). As sessões dela acabam na hora, e a tela **Entrar** passa a dizer que o acesso está bloqueado, só para quem acerta a senha. Os dados ficam guardados. **Desbloquear** (`DELETE` no mesmo endereço) devolve o acesso com a mesma senha. O dono não pode ser bloqueado. A busca automática de vagas ainda não existe: fica só a marca `blocked_at`, que ela vai precisar respeitar.

### Excluir a conta

Cada convidado exclui só a própria conta, em **Perfil** (na API, `POST /v1/account/delete`, com a senha atual em `senha`). Tudo some na hora, em uma transação: ou apaga tudo, ou não apaga nada. A vaga em si fica, porque é de todos. O mesmo e-mail só volta com um convite novo. O dono recebe 409.

- **Tabela nova com dado de pessoa:** ligue à conta com `ON DELETE CASCADE` e ponha uma linha dela no teste de exclusão (`fill`, em `internal/auth/delete_account_test.go`). Sem isso, o teste falha.
- **Cópias de segurança:** as do banco podem guardar os dados por até 30 dias depois da exclusão. A API não apaga cópias.

### Usar as candidaturas e as entrevistas

Duas regras evitam perder dados. Quem chama a API precisa seguir as duas, nas candidaturas e nas entrevistas:

- **Ao criar**, mande o cabeçalho `Idempotency-Key` com um código único por envio, como um UUID. Se a resposta não chegar, repita com o mesmo código e os mesmos dados: a API devolve o que já existe, sem criar outro. Marcar que se candidatou a uma vaga não precisa de código.
- **Ao mudar**, mande a `atualizadaEm` que está na tela: na candidatura, ao mudar etapa ou notas; na entrevista, ao remarcar ou cancelar. Se a resposta for 409, ela mudou em outro lugar: busque de novo antes de repetir.

Uma entrevista guarda o `inicio` como instante, em milissegundos, e o `fuso` em que a pessoa marcou, com nome IANA, como `America/Sao_Paulo`. A consulta por período traz as entrevistas que tocam o período, sem as canceladas.

Os dois grupos da tela **Candidaturas** saem de `GET /v1/applications?etapa=enviada` e `?etapa=entrevista`. "Virou entrevista" é `PATCH /v1/applications/{id}/stage` com `entrevista`, e para voltar atrás desfaça a última etapa em `DELETE /v1/applications/{id}/stages/{em}`.

A candidatura que veio de uma vaga traz a cópia dela em `vaga`, que não muda se a vaga mudar ou sair do banco. Só a `nota` é a de agora. A descrição vem apenas em `GET /v1/applications/{id}`. Na candidatura criada à mão, `vaga` é nula.

### Usar o perfil e a lista de cargos

`GET /v1/roles` traz os cargos prontos, e `GET` e `PUT /v1/profile` leem e trocam o que a própria pessoa procura. Não existe rota para o perfil de outra pessoa, nem para o dono. A tela **Perfil** do portal usa essas rotas. A API só guarda: a busca de vagas ainda não existe.

Para acrescentar um cargo ou um nome parecido, mude `internal/profile/roles.json` e o teste que conta os cargos:

- O `id` nunca muda de sentido nem é reaproveitado, porque fica guardado nos perfis.
- Para tirar um cargo da lista, não apague: ponha `"aposentado": true`. Ele some de `GET /v1/roles` e continua valendo para quem já o tinha.
- O mesmo nome não pode estar em dois cargos. Um teste confere.

### Usar as vagas e as marcas

Ainda não existe busca, e nenhuma rota cria vaga: sem ela, a lista de todo mundo vem vazia. Uma vaga é guardada uma vez só, e cada pessoa vê apenas as que chegaram para ela ([ADR 0012](../adrs/0012-vaga-unica-entregue-por-pessoa.md)). Para as outras, a API responde 404, como se a vaga não existisse, e isso vale também para o dono.

- **Listar:** `GET /v1/jobs?filtro=novas` traz as mais novas primeiro. Os filtros são `novas`, `todas`, `favoritas` e `com_nota`. Se `tem_mais` vier `true`, repita com `depois` e o `id` da última vaga recebida.
- **Nova** é a vaga que a pessoa ainda não abriu. Ler não muda isso: quem chama a API avisa com `PUT /v1/jobs/{id}/seen`.
- **Favoritar, descartar e dar nota** ficam em `/v1/jobs/{id}/favorite`, `/discard` e `/rating`: `PUT` marca e `DELETE` desfaz. Repetir dá no mesmo.
- **Descartada** some de todos os filtros, mas ainda abre pelo `id`. Ao desfazer, ela volta com a favorita e a nota de antes.
- **Me candidatei** é `PUT /v1/jobs/{id}/application`. Cria a candidatura com uma cópia da vaga, de qualquer site, e tira a vaga de todos os filtros. Vale também para a descartada, que deixa de estar descartada. Repetir não cria outra.
- **Corrigir a marca** é `DELETE /v1/jobs/{id}/application`. Apaga a candidatura com as etapas, as notas e as entrevistas dela, **sem volta**, e a vaga retorna à lista com a favorita e a nota.
- **Vaga com candidatura** não pode ser descartada: a API responde 409. O `candidatura` de `GET /v1/jobs/{id}` diz qual é e em que etapa está.

A descrição, o link e o nome do site vêm de fora. Mostre sempre como texto, nunca como código da página.

## Configuração

A API lê variáveis de ambiente. O arquivo `.env` é só uma ajuda para desenvolver, e a variável do ambiente sempre vence. Nunca suba o `.env`.

| Variável | Obrigatória | Para que serve |
|---|---|---|
| `API_ENDERECO` | Sem `PORT` | Endereço e porta em que a API escuta, como `127.0.0.1:8080`. Vence a `PORT` |
| `PORT` | Sem `API_ENDERECO` | Só a porta. Quem define é a hospedagem, como a Vercel |
| `API_NIVEL_LOG` | Não | `debug`, `info`, `warn` ou `error`. O padrão é `info` |
| `API_AMBIENTE` | Não | `desenvolvimento` ou `producao`. O padrão é `producao`. Só em `desenvolvimento` a API muda as tabelas ao abrir; em `producao`, ela não abre se faltar migração |
| `API_URL_PUBLICA` | Sim | Endereço da API visto pelo navegador, sem caminho |
| `PORTAL_URL` | Sim | Endereço do portal, usado nos links de convite e de nova senha |
| `BANCO_URL` | Sim | Endereço do PostgreSQL 18 ou mais novo |
| `BANCO_URL_DIRETA` | Só no `migrar` | Conexão direta (sem `-pooler`) do banco a migrar. A API não lê, e o `migrar` não lê o `.env` |
| `API_PROXIES` | Em produção | Quantos servidores nossos repassam o pedido até a API e acrescentam o IP no `X-Forwarded-For`. Sem nenhum, `0`. Na Vercel, `2`, valor medido no [ADR 0013](../adrs/0013-portal-e-api-no-mesmo-projeto.md) |
| `DONO_EMAIL` | Com `DONO_CODIGO` | E-mail da conta do dono, usado no primeiro acesso |
| `DONO_CODIGO` | Com `DONO_EMAIL` | Código secreto do primeiro acesso, com 32 caracteres ou mais: letras sem acento, números, `-` e `_` |
| `DONO_CODIGO_SENHA` | Não | Código de emergência para o [dono que esqueceu a senha](#perdi-a-senha-do-dono), com as mesmas regras do `DONO_CODIGO` e diferente dele. Vazio desliga |

Se algo faltar ou estiver errado, a API não sobe e diz qual variável arrumar.

`API_URL_PUBLICA` e `PORTAL_URL` precisam ter o mesmo nome de host. Em produção, precisam ser o mesmo endereço `https`: a hospedagem do portal repassa `/v1` para a API.

### Bloqueio por tentativas

Todas as contagens ficam no banco: reiniciar a API não zera, e valem em todas as cópias dela. Quem está bloqueado recebe 429 com o tempo de espera, mesmo com a senha ou o link certo.

| O que conta | Por quem | Limite | Bloqueio |
|---|---|---|---|
| Senha errada ao entrar ou ao excluir a conta | E-mail, com ou sem conta | 10 em 15 min | 15 min |
| Senha errada ao entrar, também em e-mail já bloqueado | Origem | 30 em 15 min | 15 min |
| Convite que não vale, somando conferir e criar conta | Origem | 10 em 15 min | 15 min |
| Link de nova senha que não vale | Origem | 10 em 15 min | 15 min |

- **Origem** é o endereço de rede de onde veio o pedido. Em IPv6, uma casa inteira (`/64`) é uma origem só. As três contagens por origem são separadas.
- **Senha certa** zera os erros do e-mail. Na origem, acertar não apaga os erros anteriores: senão, uma conta própria serviria para tentar as dos outros sem fim.
- **Não contam na origem:** campo inválido, resposta de "ocupado", acesso bloqueado pelo dono e falha da API.
- **Cada pedido conta antes de ser conferido** e é devolvido no fim. Por isso, muitos pedidos certos ao mesmo tempo, do mesmo e-mail ou da mesma origem, podem receber 429 por um instante.
- **O banco guarda só um resumo (hash)** do e-mail e da origem. Cada registro da origem deixa de contar em 15 minutos e é apagado na primeira limpeza depois de 30 minutos, quando chega outra tentativa. Excluir a conta não apaga essas linhas, porque elas não têm ligação com ela. O resumo não torna o endereço anônimo: quem tem o banco pode testar todos.

Também há um teto de 4 senhas sendo calculadas ao mesmo tempo, somando criar conta, entrar, trocar a senha e excluir a conta. Uma origem usa no máximo 2, para sobrar lugar para as outras. Quem passa disso recebe 429 e pode repetir o pedido em seguida. **Este teto fica na memória e vale para cada cópia da API**, não para a soma delas.

**Antes de publicar**, siga o [roteiro](../docs/publicar.md) e confira duas coisas:

- **`API_PROXIES` certa.** Com um número menor que o real, todo mundo divide o mesmo limite, e uma pessoa bloqueia as outras. Com um número maior, dá para inventar o endereço. Se o endereço não puder ser lido, a API avisa no log, sem mostrar o endereço.
- **Sem acesso direto à API por fora do portal.** Por ele, dá para inventar o `X-Forwarded-For` e escapar do bloqueio.

## Pastas

| Pasta | O que vai nela |
|---|---|
| `api/` | O contrato OpenAPI e a conferência dele nos testes |
| `cmd/api/` | O começo do programa: lê a configuração e liga as peças |
| `cmd/migrar/` | Mostra as migrações que faltam em um banco e só aplica com `--aplicar` |
| `internal/app/` | Monta as rotas a partir da configuração |
| `internal/application/` | Candidaturas: criar, listar, mudar de etapa, anotar e arquivar |
| `internal/auth/` | Contas por convite, login, sessões e a proteção das rotas |
| `internal/config/` | Leitura e conferência das variáveis de ambiente |
| `internal/database/` | Conexão, migrações e consultas do PostgreSQL |
| `internal/emailaddress/` | Conferência do e-mail: recusa caracteres invisíveis ou parecidos |
| `internal/interview/` | Entrevistas: marcar, remarcar, cancelar e consultar por período |
| `internal/job/` | Vagas que chegaram para cada pessoa, com as marcas, a nota e a candidatura dela |
| `internal/profile/` | O que cada pessoa procura e a lista pronta de cargos |
| `internal/docs/` | A página do Swagger e o contrato publicado |
| `internal/problem/` | Formato único de erro, o da RFC 9457 |
| `internal/request/` | O que todo assunto repete: ler o corpo e a consulta, recusar e responder |
| `internal/servidor/` | Servidor HTTP, rotas e registro dos pedidos |

Cada assunto novo ganha a própria pasta em `internal/`, com os testes ao lado do código. Código novo e rotas são em inglês. Campos do JSON e mensagens para as pessoas são em português.

### Mudar o banco

1. Crie uma migração nova em `internal/database/migrations/`, com o próximo número. Nunca mude uma que já está na `main`. Ela precisa funcionar também com a versão anterior do app.
2. Escreva a consulta em `internal/database/queries/*.sql`.
3. Gere o código Go com o [sqlc](https://sqlc.dev/). Os arquivos `.go` dessa pasta são gerados: não mude na mão.

```sh
docker run --rm -v "$(pwd):/src" -w /src sqlc/sqlc:1.31.1 generate
```

Em desenvolvimento, a API aplica a migração ao abrir. Publicada, ela só confere, e quem aplica é o comando `migrar` ([como migrar](../docs/publicar.md#migrar)).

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

Três testes guardam o desempenho das consultas de candidaturas, entrevistas e vagas com 40.000 linhas: `go test -v -run 'Indexes|PeriodReads' ./internal/database/queries`. Eles falham se uma consulta voltar a ler a tabela inteira.

O GitHub roda as verificações sem alterar arquivos em todo push na `main` e em todo PR.

## Logs

Saem em JSON, uma linha por evento. O registro de cada pedido guarda o modelo da rota, e não o endereço completo, para nenhum dado pessoal ou token parar no log.
