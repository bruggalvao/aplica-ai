# AplicaAi

Um app para receber vagas de emprego que combinam com você e acompanhar suas candidaturas. O acesso será só por convite.

> [!IMPORTANT]
> **Em construção.** Nada foi publicado na internet: por enquanto, o AplicaAi só roda no computador de quem baixa o código.

## O que já existe

- **Criar conta e entrar com e-mail e senha:** funciona só na API (a parte que roda por trás das telas). As telas ainda não existem. Por enquanto, só a conta do dono pode ser criada, porque ainda não dá para gerar convites.
- **Entrar pela tela:** ainda é pelo Discord. No computador, é um **Discord de mentira**: você escolhe uma pessoa de exemplo e entra.
- **Telas:** são as herdadas do projeto original e ainda mostram o nome FastApply. As vagas e os números são **de exemplo**, e o que as telas prometem (como o envio automático) não acontece de verdade.
- **Candidaturas e entrevistas:** a API já sabe guardar, mas as telas ainda não usam isso.
- **Robô:** busca vagas e envia candidaturas por comandos digitados no computador. Ele não está ligado ao app.

## O que ainda vem na primeira versão

- Telas para criar conta, entrar, recuperar a senha e convidar pessoas, sem Discord.
- Perfil com o que você procura (cargo, nível, cidade, remoto ou presencial).
- Busca automática de vagas, até 2 vezes por dia.
- Favoritar, descartar e um botão **Candidatar**, que abre o site da vaga. Quem se candidata é você.
- App instalável no celular e opção de excluir a conta.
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

1. Abra http://localhost:5173, clique em **Entrar com o Discord** e escolha uma pessoa marcada como **(membro)**.
2. Para testar a conta com e-mail e senha, siga [Primeiro acesso](backend/README.md#primeiro-acesso) e use a página de testes da API em http://localhost:8080/docs.
3. Para parar, aperte `Ctrl+C` e rode `docker compose down`. Os dados continuam guardados.

Se alguma porta já estiver ocupada, troque o número no arquivo `.env`.

> [!CAUTION]
> Nunca envie para o GitHub o arquivo `.env` (senhas e códigos) nem a pasta `apply_automation/dados/` (currículo e dados pessoais).

## Para quem mexe no código

| Pasta | O que tem |
|---|---|
| [`frontend/`](frontend) | As telas (React) |
| [`backend/`](backend/README.md) | A API (Go) e o banco de dados (PostgreSQL) |
| [`apply_automation/`](apply_automation/README.md) | O robô (Node.js) |
| [`docs/`](docs), [`specs/`](specs), [`plans/`](plans), [`adrs/`](adrs) | Produto, desenho, regras, planos e decisões técnicas |

- **Mudanças:** cada uma entra por um pull request (pedido de revisão) para a `main`.
- **Testes:** rodam no seu computador, porque as verificações automáticas do GitHub estão paradas por enquanto. Os comandos estão em [AGENTS.md](AGENTS.md#commands).

## Origem, licença e créditos

O AplicaAi começou a partir do [FastApply](https://github.com/lucasmarujo/FastApply), de Lucas Marujo e contribuidores, e segue como um projeto próprio.

Licença [MIT](LICENSE).

Os componentes animados das telas vêm do [Fluid UI](https://fluidui.willradoux.com/).
