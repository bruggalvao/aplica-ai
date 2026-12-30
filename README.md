# AplicaAi

Um app para receber vagas de emprego que combinam com você e acompanhar suas candidaturas. O acesso será só por convite.

> [!IMPORTANT]
> **Em construção.** Só o ambiente de teste (DEV, com dados fictícios) está no ar; a versão oficial (PROD) ainda não foi publicada. O roteiro e a situação atual estão em [docs/publicar.md](docs/publicar.md).

## O que já existe

- **Criar conta e entrar com e-mail e senha:** já funciona pelas telas. O dono gera, copia e cancela os convites na tela **Convidados** ([como convidar](backend/README.md#convidar-alguém)).
- **Telas de dentro do app:** **Vagas**, **Candidaturas** e **Perfil**, mais **Convidados** para o dono. A tela **Vagas** já lê a API (lista, filtros, descrição completa, favoritar e descartar com desfazer, também arrastando o cartão no celular, nota de 1 a 10, botão **Candidatar**, que na volta do site pergunta se você se candidatou, e **Me candidatei** com desfazer), mas abre vazia até a busca existir. **Candidaturas** também lê a API: dois grupos (**Me candidatei** e **Entrevista**), **Virou entrevista** com desfazer, a cópia guardada da vaga e a correção de uma marca errada, que pergunta antes de apagar uma candidatura que já avançou.
- **Perfil:** guarda na sua conta o que você procura (cargos, nível, cidade, remoto ou presencial) e os horários da busca, e aparece igual em outro aparelho. A busca ainda não está ligada. É também onde a pessoa exclui a própria conta.
- **Candidaturas e entrevistas:** a API já sabe guardar. Pelo portal dá para marcar e desmarcar a candidatura e a entrevista. As anotações e os dados de cada entrevista só existem na API.
- **App instalável no celular:** dá para instalar pelo **Perfil** (botão no Chrome/Edge e passo a passo no iPhone/iPad), com tela própria sem internet e sem guardar dados da conta no aparelho ([docs/app-instalavel.md](docs/app-instalavel.md)). Falta conferir em aparelho real depois de publicar.
- **Robô:** busca vagas e envia candidaturas por comandos digitados no computador. Ele não está ligado ao app.

## O que ainda vem na primeira versão

- Busca automática de vagas, até 2 vezes por dia.
- Publicação na internet, usando só planos grátis.

O plano completo, inclusive o que fica para depois, está em [docs/PRD.md](docs/PRD.md). O visual aprovado está em [docs/DESIGN.md](docs/DESIGN.md).

## Rodar no seu computador

### Tudo com Docker

Você precisa do [Git](https://git-scm.com/downloads) e do [Docker Desktop](https://www.docker.com/products/docker-desktop/) aberto (ele monta tudo sozinho). No Linux, serve o Docker Engine com Compose 2.22 ou mais novo.

```sh
git clone https://github.com/bruggalvao/aplica-ai.git
cd aplica-ai
cp .env.example .env
docker compose up --watch
```

A primeira vez demora alguns minutos. Depois:

1. Crie a sua conta, a do dono: siga [Primeiro acesso](backend/README.md#primeiro-acesso). Você preenche `DONO_EMAIL` e `DONO_CODIGO` no `.env` e abre `http://localhost:5173/#convite/<código>`.
2. Nas próximas vezes, entre em http://localhost:5173 com o seu e-mail e a sua senha.
3. Para parar, aperte `Ctrl+C` e rode `docker compose down`. Os dados continuam guardados.

Se alguma porta já estiver ocupada, troque o número no arquivo `.env`. Depois de editar o `.env`, pare (passo 3) e suba de novo: com o app ligado, a mudança não vale.

> [!CAUTION]
> Nunca envie para o GitHub o arquivo `.env` (senhas e códigos) nem a pasta `apply_automation/dados/` (currículo, dados pessoais e os logins do robô).

### Ligado junto com o FastApply

O portal e a API dos dois usam as mesmas portas. Para ter os dois ligados no mesmo computador, deixe estas três linhas assim no `.env` do AplicaAi e suba de novo (a do banco já vem assim em um `.env` novo):

```sh
PORTAL_PORTA=5174
API_PORTA=8081
BANCO_PORTA=5433
```

O AplicaAi passa a abrir em http://localhost:5174, e a página de testes da API em http://localhost:8081/docs. Onde os outros guias citam 5173 ou 8080, use esses números.

- **Portal fora do Docker:** `npm run dev` manda os pedidos para a porta 8080. Com os dois ligados, essa é a API do FastApply. Antes de rodar, aponte para a do AplicaAi: `API_PROXY_ALVO=http://localhost:8081 npm run dev` (no PowerShell: `$env:API_PROXY_ALVO='http://localhost:8081'; npm run dev`).
- **Login:** o navegador não separa o login por porta, então entrar em um desconecta você do outro. Para usar os dois ao mesmo tempo, abra um deles em uma janela anônima.
- **Testes da API:** eles procuram o banco na porta 5433, a do AplicaAi. Não aponte `TESTE_BANCO_URL` para a 5432, que é a do FastApply.
- **API fora do Docker:** antes de rodá-la, confira se `BANCO_URL` no `backend/.env` usa a porta 5433: um `.env` antigo ainda aponta para a 5432. Com a 5432, ela liga no banco do FastApply, muda as tabelas e **apaga as contas sem e-mail, com todos os dados delas**, mesmo que depois pare porque a porta está ocupada. Nesse arquivo, mude também `API_ENDERECO=127.0.0.1:8081`, `API_URL_PUBLICA=http://localhost:8081` e `PORTAL_URL=http://localhost:5174`.

## Para quem mexe no código

| Pasta | O que tem |
|---|---|
| [`frontend/`](frontend) | As telas (React) |
| [`backend/`](backend/README.md) | A API (Go) e o banco de dados (PostgreSQL) |
| [`apply_automation/`](apply_automation/README.md) | O robô (Node.js) |
| [`docs/`](docs), [`specs/`](specs), [`plans/`](plans), [`adrs/`](adrs) | Produto, desenho, regras, planos e decisões técnicas |

- **Mudanças:** cada uma entra por um pull request (pedido de revisão) para a `main`.
- **Testes:** rodam no GitHub em todo pull request e também podem ser rodados no seu computador. Os comandos estão em [AGENTS.md](AGENTS.md#commands).
- **Testes de tela:** dentro de `frontend/`, instale as dependências com `npm ci`, baixe os navegadores uma vez com `npx playwright install chromium webkit` e rode tudo com `npm run test:e2e`. Eles usam o site montado, com os cabeçalhos de segurança do `vercel.json`. Cada teste roda em três perfis: computador (Chrome), iPhone (WebKit, o motor do Safari) e Android (Chrome de celular).
- **Aparelho de verdade:** o iPhone e o Android dos testes são simulados e não substituem o teste em um aparelho real. O zoom ao tocar em um campo, o teclado e a instalação na tela de início só dão para conferir nele ([roteiro de aparelho real](docs/app-instalavel.md#conferir-em-aparelho-de-verdade)).

## Origem, licença e créditos

O AplicaAi começou a partir do [FastApply](https://github.com/lucasmarujo/FastApply), de Lucas Marujo e contribuidores, e segue como um projeto próprio.

Licença [MIT](LICENSE).

Os componentes animados das telas vêm do [Fluid UI](https://fluidui.willradoux.com/).
