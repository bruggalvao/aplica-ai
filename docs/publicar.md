# Publicar o AplicaAi

Como pôr uma versão no ar, guardar cópia do banco e voltar atrás.

> [!IMPORTANT]
> **Só DEV está no ar, desde 30/12/2026, com dados de teste.** PROD ainda não foi publicada: ela é a próxima etapa da [APAI-45](https://projectsbgg.atlassian.net/browse/APAI-45). O que a etapa DEV mostrou na prática está marcado com **Visto em DEV**. O que falta provar está em [Roteiro DEV](#roteiro-dev).

## Regras que não mudam

- **PROD só com o OK do dono, na hora.** Restaurar um banco também.
- **A API publicada nunca muda o banco ao abrir.** Ela confere: se faltar migração (mudança nas tabelas), não abre e diz no log qual falta. Quem aplica é o comando `migrar`.
- **`dev` sempre antes de `production`,** e nenhum dado sai de `production` para `dev`.
- **Toda migração precisa funcionar com a versão anterior do app.** Voltar a versão não desfaz o banco. Apagar ou renomear uma coluna leva duas publicações.
- **Segredo não vai** para conversa, print, card, commit nem histórico do terminal.
- **Agentes não leem o banco de produção.**

## Os dois ambientes

| | DEV | PROD |
|---|---|---|
| Projeto na Vercel | `aplica-ai-dev` | `aplica-ai` |
| Endereço | `aplica-ai-dev.vercel.app` | `aplica-ai-app.vercel.app` |
| Publica | Sozinho, a cada mudança na `main` | À mão, a partir de uma tag `vX.Y.Z` |
| Ligado ao GitHub | Sim | Não |
| Banco no Neon | `dev` | `production` |
| Dados | Só de teste | Reais |

> [!CAUTION]
> **Reserve o endereço antes de usar.** `aplica-ai-app.vercel.app` foi aprovado, mas ainda não é nosso. Ele só entra em `PORTAL_URL`, em `API_URL_PUBLICA` ou em um convite depois de aparecer como válido em **Domains**, no projeto `aplica-ai`. O endereço de DEV (`aplica-ai-dev.vercel.app`) já está reservado; o de PROD ainda não.
>
> **`aplica-ai.vercel.app` é de outro site.** Nunca use esse endereço: quem digitasse a senha lá entregaria a senha a estranhos.

### Variáveis

As mesmas nos dois projetos, cada um com os seus valores. Marque **só o ambiente Production** da Vercel: assim, uma publicação de teste criada por engano não alcança banco nenhum.

| Variável | Valor |
|---|---|
| `API_AMBIENTE` | `producao`, também em DEV, para testar as mesmas travas |
| `API_URL_PUBLICA` e `PORTAL_URL` | O endereço do ambiente, igual nas duas, com `https://` |
| `API_PROXIES` | `2` nos dois. Se mudar o domínio, puser uma CDN (servidor intermediário) na frente ou trocar o tipo de servidor, [meça de novo](#origem-real) |
| `BANCO_URL` | Conexão compartilhada do Neon (com `-pooler`) do banco daquele ambiente |
| `DONO_EMAIL` e `DONO_CODIGO` | Só durante o [primeiro acesso](#primeiro-acesso-em-prod) |
| `DONO_CODIGO_SENHA` | Vazia. Só para o dono que esqueceu a senha, e apagada depois do uso ([backend/README.md](../backend/README.md)) |

A API não usa `BANCO_URL_DIRETA`: essa fica só com quem roda o `migrar`, e nunca vai para a Vercel.

Marque `BANCO_URL` e os códigos do dono como **Sensitive** no painel da Vercel, para o valor não poder ser lido depois. **Visto em DEV:** a linha de comando não devolve mais o valor de `BANCO_URL`.

Para cadastrar, use o painel da Vercel ou este comando, que pede o valor sem deixar no histórico:

```sh
read -rs VALOR && printf %s "$VALOR" | vercel env add BANCO_URL production --sensitive; unset VALOR
```

## Preparar o terminal

Os comandos são para o Git Bash. Faça uma vez por janela, e use uma janela para cada banco. A senha não aparece ao colar e some ao fechar a janela.

```sh
export PGHOST=...       # servidor da conexão DIRETA, sem -pooler
export PGUSER=...
export PGDATABASE=...
export PGSSLMODE=require PGCHANNELBINDING=require
read -rs PGPASSWORD && export PGPASSWORD
```

O `migrar` pede o endereço direto inteiro, copiado do Neon com **Connection pooling** desligado:

```sh
read -rs BANCO_URL_DIRETA && export BANCO_URL_DIRETA
```

## Copiar o banco

Antes de cada publicação em PROD, e uma vez por mês, são **duas cópias**: um arquivo no PC e uma foto no Neon. Precisa do Docker ligado.

1. Crie o arquivo, fora do repositório e fora de pasta sincronizada com a nuvem:

   ```sh
   mkdir -p ~/copias-aplicaai
   COPIA=~/copias-aplicaai/production-$(date +%Y-%m-%d-%H%M).dump
   docker run --rm -e PGHOST -e PGUSER -e PGDATABASE -e PGPASSWORD -e PGSSLMODE -e PGCHANNELBINDING \
     postgres:18.7-alpine3.25 pg_dump -Fc > "$COPIA"
   ```

2. **Confira restaurando** em um banco vazio e isolado, sem porta aberta:

   ```sh
   docker run -d --name aplicaai-conferir --network none --tmpfs /var/lib/postgresql \
     -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18.7-alpine3.25
   until docker exec aplicaai-conferir pg_isready -h 127.0.0.1 -U postgres; do sleep 1; done
   docker exec -i aplicaai-conferir pg_restore -U postgres -d postgres --no-owner --no-acl --exit-on-error < "$COPIA"
   ```

3. Conte as linhas de cada tabela nos dois lados. As listas precisam ser iguais, a não ser pelo que alguém fez no app entre a cópia e a contagem:

   ```sh
   CONTAR="select table_name, (xpath('//n/text()', query_to_xml(format('select count(*) as n from %I', table_name), false, true, '')))[1] as linhas from information_schema.tables where table_schema = 'public' order by 1"
   docker exec aplicaai-conferir psql -U postgres -c "$CONTAR"
   docker run --rm -e PGHOST -e PGUSER -e PGDATABASE -e PGPASSWORD -e PGSSLMODE -e PGCHANNELBINDING \
     postgres:18.7-alpine3.25 psql -c "$CONTAR"
   ```

4. Apague o banco de conferência, que tem dados reais: `docker rm -f aplicaai-conferir`.
5. Só agora troque a foto no Neon. O plano grátis guarda uma: apague a antiga e crie a nova em **Create snapshot**, com vencimento em 30 dias.

**Se algum passo falhar, não publique e não apague a cópia anterior.**

### Apagar o que venceu

Nenhuma cópia passa de 30 dias, no PC ou no Neon. Liste primeiro, olhe, e só depois apague:

```sh
find ~/copias-aplicaai -name '*.dump' -mtime +28
```

Se a única cópia boa está para vencer, faça e confira outra antes.

## Migrar

Dentro de `backend/`, com o [terminal preparado](#preparar-o-terminal):

```sh
go run ./cmd/migrar             # só mostra o que falta
go run ./cmd/migrar --aplicar   # aplica
go run ./cmd/migrar             # confere: "Nada para aplicar."
```

Leia as linhas `Banco:` e `Servidor:` antes de aplicar. O comando recusa endereço com `-pooler` e nunca mostra usuário ou senha.

**A migração `00011_tentativa_por_origem.sql` precisa entrar em cada ambiente:** primeiro em `dev`, com DEV conferido, e só depois em `production`. Sem ela, a API publicada não abre.

Em DEV, a `main` publica sozinha. Por isso, **uma mudança com migração precisa migrar `dev` antes de entrar na `main`**. Senão, DEV fica fora do ar até alguém migrar.

## Voltar atrás

### O app

```sh
vercel rollback
```

- Volta portal e API juntos, com as variáveis que valiam antes.
- No plano grátis, só para a versão imediatamente anterior.
- Depois disso, a publicação seguinte não assume o endereço sozinha: é preciso rodar `vercel promote <endereço da publicação>`. Se uma publicação nova não aparecer no endereço, confira na Vercel se `autoAssignCustomDomains` (a opção que aponta o endereço para a versão nova) ficou desligado: **em DEV estava**, e nenhuma publicação assumiria o endereço.
- O banco não volta. É por isso que a migração precisa aceitar a versão anterior.
- **Na primeira publicação não há versão anterior.** Se falhar, pause o projeto: `vercel project pause aplica-ai`.

### O banco

É o último recurso: perde o que as pessoas fizeram depois da cópia. **Só com o OK do dono.**

1. Pause o projeto, para ninguém escrever durante a volta.
2. Percebeu em até 6 horas? Use a restauração do histórico do Neon. Depois disso, a foto. O Neon guarda o estado de antes em uma ramificação `(old)`, e a conexão continua a mesma.
3. Sem histórico nem foto, restaure o arquivo em uma ramificação **nova e vazia**, confira a contagem e só então aponte `BANCO_URL` para ela. Nunca restaure por cima de `production`.
4. **Exclua de novo as contas** que tinham sido excluídas depois da cópia: a restauração as traz de volta.
5. Rode o `migrar` para conferir, tire a pausa e refaça a [conferência](#conferir).
6. Apague a ramificação `(old)` em até 30 dias: ela também é uma cópia.

## Conferir

Depois de cada publicação, no endereço do ambiente:

- [ ] O portal abre, e o console do navegador não mostra bloqueio de "Content Security Policy".
- [ ] `curl -sI <endereço>/` e `curl -si <endereço>/v1/account` trazem `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy` e `Permissions-Policy`. **Visto em DEV:** os quatro chegam também nas respostas da API.
- [ ] `GET /v1/account` sem login responde 401, com `Cache-Control: no-store`. As páginas e `/sw.js` respondem `public, max-age=0, must-revalidate`.
- [ ] `/docs` e `/openapi.yaml` não mostram a API.
- [ ] Um `POST` vindo de outro site é recusado: `curl -si -X POST <endereço>/v1/auth/logout -H 'Origin: https://exemplo.com'` responde 403.
- [ ] O log não tem e-mail, endereço de rede, código nem senha.
- [ ] Com API e banco parados há mais de 5 minutos, a primeira abertura funciona. O Neon já levou 3,2 s para acordar, e a API desiste em 5 s.

Nos primeiros segundos depois da troca, portal e API podem responder em versões diferentes. É esperado.

### Origem real

Na primeira publicação de cada ambiente, e de novo se mudar o domínio, a CDN ou o tipo de servidor:

1. De duas redes diferentes (casa e 4G), erre o convite até travar uma. A outra precisa continuar livre.
2. Repita da rede travada com um `X-Forwarded-For` inventado. **Ela precisa continuar travada.** Se destravar, pause o projeto: qualquer pessoa escaparia do limite.
3. Espere os 15 minutos do bloqueio. Não anote os endereços de rede em lugar nenhum.
4. **Só em DEV, antes de ligar a regra do firewall:** do PC, mande 40 logins ao mesmo tempo, com e-mails inventados. Enquanto isso, entre pelo celular, no 4G, com uma conta de teste. **O celular precisa entrar.** A rede do PC pode ficar travada por 15 minutos: é o esperado.

## Proteções na Vercel

Em cada projeto, antes de publicar (em DEV, menos a regra do firewall):

- **Endereços gerados pedem login da Vercel** (Deployment Protection, `ssoProtection` em `all_except_custom_domains`). Um endereço gerado precisa responder 302. **Nunca desligue para testar no celular:** use o endereço do ambiente.
- **Nenhuma chave de bypass** (Protection Bypass for Automation). Quem tiver a chave entra sem login.
- **Git Fork Protection ligada,** em DEV: PR de fora não publica sem autorização.
- **Firewall:** uma regra, por endereço de rede, de 30 pedidos por minuto, para `POST` em `/v1/auth/login`, `/v1/accounts`, `/v1/invites/check` e `/v1/auth/password`. Em DEV, ligue logo depois da prova de origem real. Em PROD, antes de publicar.

## Roteiro DEV

**O time faz; o dono entra na Vercel e no Neon quando o terminal pedir.**

1. Use o projeto `aplica-ai-dev`, que já existe: a APAI-17 o deixou pausado e sem publicação. Confira se continua assim, reserve `aplica-ai-dev.vercel.app`, confira e cadastre todas as [variáveis](#variáveis) e ligue as [proteções](#proteções-na-vercel), menos a regra do firewall, que entra no passo 5. **Ainda não ligue ao GitHub:** ligar pode publicar na hora.
2. [Migre](#migrar) o banco `dev`, inclusive a `00011`.
3. Tire a pausa do projeto e ligue ao GitHub, com `main` como branch de produção. Confira também que `gitProviderOptions.createDeployments` (a publicação automática pelo GitHub) está `enabled`: desligado, nem a `main` publica, e a prova do passo 4 não prova nada. Confira que a montagem achou `cmd/api`, e não `cmd/migrar`. **Visto em DEV:** achou `cmd/api`, em `gru1` (São Paulo), e ligar ao GitHub não publicou sozinho. A primeira publicação foi pedida à mão, a partir da `main`.
4. **Prove que só a `main` publica:** abra uma PR, que pode ser a próxima PR de verdade. Nenhuma publicação pode aparecer no projeto, nem como teste. Se aparecer, desligue o projeto do GitHub e corrija antes de seguir. **Visto em DEV:** a PR #45 não gerou publicação nenhuma.
5. Crie a conta de teste do dono, com os passos 1 a 4 do [primeiro acesso](#primeiro-acesso-em-prod), mas com os valores de DEV e um e-mail inventado. Faça a [conferência](#conferir) e a prova de [origem real](#origem-real). Depois ligue a regra do firewall e teste.
6. Com contas de teste: convite, login, nova senha, Perfil e excluir conta.
7. Siga o [roteiro de aparelho real](app-instalavel.md#conferir-em-aparelho-de-verdade), em um iPhone e um Android.
8. Ensaie a volta: publique outra versão, rode `vercel rollback`, confira e use `vercel promote` para retomar.
9. Ensaie a cópia: copie o `dev`, restaure e conte as linhas.

**Situação em 30/12/2026:**

| Passo | Situação |
|---|---|
| 1 a 4 | Feitos |
| 5 | Conta do dono criada e conferência feita. **Faltam** apagar `DONO_EMAIL` e `DONO_CODIGO`, a prova de origem real e a regra do firewall |
| 6 | Feito, com contas de teste |
| 7 | **Falta:** precisa dos aparelhos |
| 8 | **Falta:** precisa de uma segunda versão na `main` |
| 9 | Feito: as contagens das 13 tabelas bateram |

## Roteiro PROD

```mermaid
flowchart TD
  A[Cinco checks verdes e DEV conferido] --> B[OK do dono, na hora] --> C[pg_dump conferido e foto no Neon]
  C --> D[Migrar production pela conexão direta] --> E[Tag e publicação]
  E --> F{Conferência passou?}
  F -->|Sim| G[Primeiro acesso do dono]
  F -->|Não| H[Voltar a versão ou pausar, e avisar]
```

1. Reserve `aplica-ai-app.vercel.app` em **Domains** do projeto `aplica-ai`. Se não estiver livre, pare e pergunte ao dono.
2. Cadastre as variáveis e ligue as proteções. **Não ligue ao GitHub.**
3. **Só na primeira vez:** olhe o que há em `production`. Deve estar vazio. Se tiver qualquer conta, pare: a migração 00006 apaga contas sem e-mail.
4. [Copie](#copiar-o-banco) o banco e confira as cópias.
5. [Migre](#migrar) `production`, inclusive a `00011`.
6. Publique de uma cópia limpa da tag, sem `.env`:

   ```sh
   git clone --branch vX.Y.Z --depth 1 https://github.com/bruggalvao/aplica-ai.git aplica-ai-vX.Y.Z
   cd aplica-ai-vX.Y.Z
   vercel link --project aplica-ai
   vercel --prod
   ```

   O endereço passa para a versão nova na hora.
7. Faça a [conferência](#conferir) e a prova de [origem real](#origem-real). Se algo falhar, [volte](#voltar-atrás).

### Primeiro acesso em PROD

1. Gere o código direto em um arquivo local, sem mostrar na tela: `openssl rand -hex 32 > ~/codigo-dono.txt`.
2. Cadastre `DONO_CODIGO` a partir do arquivo (`tr -d '\r\n' < ~/codigo-dono.txt | vercel env add DONO_CODIGO production --sensitive`) e `DONO_EMAIL`, também com `--sensitive`. Publique de novo.
3. O dono abre `<endereço>/#convite/<código>` e cria a conta.
4. Apague as duas variáveis (`vercel env rm DONO_EMAIL production` e `vercel env rm DONO_CODIGO production`), publique de novo e apague o arquivo. **Visto em DEV:** a Vercel não deixou um agente apagar as variáveis, nem com `--yes`: pediu a confirmação de uma pessoa. Quem confirma é o dono, no terminal ou no painel. O app não deixa excluir a conta do dono. Mas, se ela sumir do banco enquanto as duas existirem, o código volta a valer. `vercel rollback` também traz de volta as variáveis da versão anterior: só volte para uma versão publicada depois de apagar as duas.
5. Convide uma pessoa de teste, entre pelo celular, troque a senha e exclua essa conta.
6. Antes do primeiro convidado, saia da conta do Neon no terminal.

## Checklist de segurança

A Security assina antes de PROD:

- [ ] APAI-17 e APAI-18 fechadas e medidas neste endereço, com duas redes.
- [ ] CSP sem `unsafe-inline` em script e sem erro no console.
- [ ] Nenhum segredo no repositório, no log da montagem ou no portal montado.
- [ ] Senhas de DEV e PROD diferentes. `DONO_*` vazias depois do uso.
- [ ] PR não publica, nem de fora. Endereços gerados pedem login, e não há chave de bypass.
- [ ] Regra do firewall ligada e testada.
- [ ] Duas etapas ligadas nas contas da Vercel, do Neon e do GitHub, se o dono aceitar.
- [ ] Uso do plano grátis olhado na primeira semana (4 horas de processador por mês).
- [ ] [docs/acesso.md](acesso.md) e as telas que falam de cópias dizem "até 30 dias". Nada mais velho no PC nem no Neon.
- [ ] Nenhum link aponta para `aplica-ai.vercel.app`.
