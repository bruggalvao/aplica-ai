> [!NOTE]
> **AplicaAi** é um projeto independente que começou a partir do código do [FastApply](https://github.com/lucasmarujo/FastApply) (licença MIT). O texto abaixo ainda descreve o FastApply e será atualizado.

<div align="center">

<img src="docs/assets/banner.png" alt="FastApply: a vaga certa, o currículo certo. Acha vagas remotas, adapta o currículo, se candidata e mostra tudo num portal." />

<br />
<br />

<img src="https://img.shields.io/badge/React%2019-111111?style=flat-square&logo=react&logoColor=00A9D5" alt="React 19" />
<img src="https://img.shields.io/badge/TypeScript-111111?style=flat-square&logo=typescript&logoColor=00A9D5" alt="TypeScript" />
<img src="https://img.shields.io/badge/Go-111111?style=flat-square&logo=go&logoColor=00A9D5" alt="Go" />
<img src="https://img.shields.io/badge/Node.js%2022%2B-111111?style=flat-square&logo=nodedotjs&logoColor=00A9D5" alt="Node.js 22 ou mais novo" />
<img src="https://img.shields.io/badge/LaTeX-111111?style=flat-square&logo=latex&logoColor=00A9D5" alt="LaTeX" />
<a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-FFCE00?style=flat-square&labelColor=111111" alt="Licença MIT" /></a>

[![Backend](https://github.com/lucasmarujo/FastApply/actions/workflows/backend.yml/badge.svg?branch=main)](https://github.com/lucasmarujo/FastApply/actions/workflows/backend.yml)
[![Portal](https://github.com/lucasmarujo/FastApply/actions/workflows/frontend.yml/badge.svg?branch=main)](https://github.com/lucasmarujo/FastApply/actions/workflows/frontend.yml)
[![Robô](https://github.com/lucasmarujo/FastApply/actions/workflows/robo.yml/badge.svg?branch=main)](https://github.com/lucasmarujo/FastApply/actions/workflows/robo.yml)

**[O produto e os times](PRODUTO.md)** · **[Como rodar](#como-rodar)** · **[Como contribuir](#como-contribuir)** · **[Issues](https://github.com/lucasmarujo/FastApply/issues)**

</div>

## <img src="frontend/public/assets/logo.svg" width="24" align="center" alt="" /> O que é

O FastApply cuida da parte repetitiva de procurar emprego. Ele acha vagas remotas, adapta o currículo para cada uma **sem inventar nada**, envia a candidatura e mostra o andamento num portal.

**Vem aí:** a automação também vai mandar um e-mail para o recrutador, mostrando interesse na vaga e com o currículo adaptado em PDF.

**[Veja o portal no ar](https://fastapply-three.vercel.app)**: o login é pelo Discord, só para membros do servidor da Acelera Dev.

| Tela | O que mostra |
|---|---|
| [Candidaturas](https://fastapply-three.vercel.app/#candidaturas) | Cada vaga na sua etapa, da enviada à oferta |
| [Fila do robô](https://fastapply-three.vercel.app/#fila) | O que vai ser enviado e o que parou no captcha |
| [Análises](https://fastapply-three.vercel.app/#analises) | Onde mais respondem e quais vagas valem o envio |
| [Perfil](https://fastapply-three.vercel.app/#perfil) | Currículo em LaTeX com nota de ATS na hora |

> [!IMPORTANT]
> O projeto está em construção. O portal é um protótipo com **dados de exemplo**: a API já guarda candidaturas e entrevistas, mas o portal ainda não usa. Ele também não conversa com o robô. Nele, o robô, o Google Agenda e o Mentor IA são simulados.

## O que tem aqui

| Pasta | O que é | Stack | Estado |
|---|---|---|---|
| [`frontend/`](frontend) | Portal de acompanhamento | React, TypeScript, Vite, Tailwind | Protótipo |
| [`apply_automation/`](apply_automation) | Robô que busca vagas, adapta o currículo e envia | Node.js, LaTeX | Funciona pela linha de comando |
| [`backend/`](backend) | API e MCP do FastApply | Go | Login pelo Discord, candidaturas e entrevistas prontos, além de criar conta por convite e entrar com e-mail e senha (ainda sem tela). Falta ligar o portal a eles |

A visão completa, com stacks, squads e roteiro, está em **[PRODUTO.md](PRODUTO.md)**.

## Como rodar

### Tudo com Docker

O jeito mais rápido de começar. Sobe o portal, a API e o banco com um comando, sem instalar Node nem Go. Precisa só do [Docker Desktop](https://www.docker.com/products/docker-desktop/) no Windows e no macOS, ou do Docker Engine com o Compose 2.22 ou mais novo no Linux.

Só na primeira vez, crie a configuração:

```sh
cp .env.example .env
```

Depois, suba tudo:

```sh
docker compose up --watch
```

A primeira subida demora alguns minutos, porque baixa as imagens e compila a API. Quando `docker compose ps` mostrar os três serviços como `healthy`, abra http://localhost:5173 e entre pelo Discord de mentira. Ao salvar um arquivo, o portal atualiza a tela e a API reinicia sozinha.

| Comando | Faz |
|---|---|
| `docker compose up --watch` | Sobe tudo e acompanha as mudanças nos arquivos |
| `docker compose down` | Desliga tudo. Os dados do banco continuam guardados |
| `docker compose down -v` | Desliga e **apaga** os dados do banco |
| `docker compose logs -f api` | Mostra os logs da API |

Se uma porta já estiver em uso, troque `PORTAL_PORTA`, `API_PORTA` ou `BANCO_PORTA` no `.env`. As portas abrem só para a sua máquina. O robô não roda no Docker: ele usa o seu navegador. Veja [Robô](#robô).

### Portal

Precisa do Node 22 ou mais novo.

```sh
cd frontend
npm install
npm run dev
```

Abra o endereço que aparecer no terminal (normalmente http://localhost:5173). O portal pede login, então a [API](#api) precisa estar rodando em http://localhost:8080.

| Comando | Faz |
|---|---|
| `npm run dev` | Sobe o portal e atualiza a tela a cada mudança |
| `npm test` | Roda os testes |
| `npm run test:e2e` | Abre o portal num navegador de verdade e confere se a tela inicial aparece |
| `npm run build` | Confere os tipos e gera a versão final em `dist/` |

O teste de tela não precisa da API, do Go nem do Docker. Na primeira vez, e quando o Playwright for atualizado, baixe o navegador dele com `npx playwright install chromium` (no Linux, acrescente `--with-deps`). O comando liga o portal na porta 4180 e desliga no final. Para testar um endereço que já está no ar, informe `E2E_URL`:

```sh
E2E_URL=https://exemplo.com npm run test:e2e
```

No PowerShell: `$env:E2E_URL = 'https://exemplo.com'; npm run test:e2e`.

As verificações de código estão em [Como contribuir](#verificações).

### API

Precisa do Go e do Docker. Os comandos e a configuração estão em [`backend/README.md`](backend/README.md).

No ar, a Vercel repassa `/v1` para a API, como diz o [`frontend/vercel.json`](frontend/vercel.json). Quem hospeda a própria cópia troca o endereço lá.

### Robô

Ele precisa de mais coisas instaladas: navegador, compilador de LaTeX e um agente de código. O passo a passo está em [`apply_automation/README.md`](apply_automation/README.md).

> [!CAUTION]
> Currículo, respostas e logins ficam em `apply_automation/dados/`, fora do git. Nunca suba essa pasta nem o `.env`.

## Como contribuir

O trabalho é dividido em 3 squads de 4 pessoas. As tarefas são [issues](https://github.com/lucasmarujo/FastApply/issues), acompanhadas no [quadro kanban](https://github.com/users/lucasmarujo/projects/3).

Toda pessoa ou agente que criar uma issue deve seguir o [padrão oficial dos cards](docs/cards.md). Use o mesmo nome na label e no campo **Squad** do Project. No início do título, coloque o nome entre colchetes.

| Início do título | Label e Squad | Cuida de |
|---|---|---|
| `[IA]` | `IA` | Vagas, currículo, robô e Mentor |
| `[Backend]` | `Backend` | API, dados e MCP |
| `[Frontend]` | `Frontend` | Portal |
| `[Devops]` | `Devops` | Infraestrutura, CI e decisões gerais do projeto |

1. Pegue uma issue do seu squad e coloque seu nome nela.
2. Faça a mudança e rode as [verificações](#verificações) na pasta em que mexeu.
3. Faça push direto na `main`, se for contribuidor, ou abra um PR com a label do squad e espere **2 aprovações**. Isso é um combinado do time: o GitHub não bloqueia.

### Verificações

Em cada PR e push na `main`, o GitHub verifica os projetos cujas pastas ou workflows mudaram. Alterar `biome.jsonc` aciona o portal e o robô. Para reproduzir a CI, use Node 26, rode `npm ci` na pasta do projeto e execute os comandos de verificação abaixo. No portal, termine com `npm run build`. Os testes do robô usam simulações e dispensam credenciais e dados pessoais.

Os comandos são os mesmos em `frontend/` e em `apply_automation/`. Os da API estão em [`backend/README.md`](backend/README.md#verificações).

| Comando | Faz |
|---|---|
| `npm run lint` | Procura erros comuns |
| `npm run format` | Arruma o estilo do código |
| `npm run format:check` | Confere o estilo, sem mudar nada |
| `npm run typecheck` | Confere os tipos |
| `npm test` | Roda os testes |

O lint e o format usam o [Biome](https://biomejs.dev/). As regras dos dois projetos ficam em [`biome.jsonc`](biome.jsonc), com o motivo de cada exceção.

O passo a passo completo está em [Fluxo de trabalho](PRODUTO.md#fluxo-de-trabalho).

### Proteções automáticas

- **`.gitignore` da raiz:** deixa de fora, em qualquer pasta, todo `.env` (menos o `.env.example`), todo PDF, `node_modules/` e `dist/`. Também deixa de fora os dados do robô em `apply_automation/dados/`. O workflow [Repositório](.github/workflows/repositorio.yml) confere essas regras sempre que um `.gitignore` muda.
- **Dependabot:** toda segunda abre um PR de atualização por pasta, com a label do squad que cuida dela: `frontend/`, `apply_automation/`, `backend/` e as Actions. Atualização de versão major vem num PR separado. Revise como qualquer PR.

#### Para o dono do repositório

Esta parte não dá para fazer por código. Em **Settings → Code security**, ligue:

- **Secret scanning** e **Push protection**: o GitHub recusa um push que tenha token ou senha de verdade.
- **Dependabot alerts** e **Dependabot security updates**: avisam sobre dependência com falha conhecida e já abrem o PR com a correção.

## Licença

O FastApply é open source, com a [licença MIT](LICENSE): pode usar, mudar e compartilhar, mantendo o aviso de autoria. Código de terceiros dentro do projeto mantém a licença e o autor originais.

## Créditos

Os componentes animados do portal vêm do [Fluid UI](https://fluidui.willradoux.com/).
