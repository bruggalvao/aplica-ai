# ADR 0004 — Robô de busca em Node, no Render

Status: Accepted · Date: 2026-12-22 · Jira: TODO (projeto ainda sem chave)

## Context
- O robô em Node já busca no LinkedIn, na Gupy e em sites de empresas, sem login e sem IA.
- Ele não pode depender do PC do usuário.
- As [regras da Vercel](https://vercel.com/docs/limits/fair-use-guidelines) proíbem scrapers. As [do Render](https://render.com/acceptable-use) proíbem coletar dados do próprio Render e não citam sites de fora.
- O LinkedIn proíbe coleta automática nos termos dele. O usuário conhece o risco e manteve a busca automática.
- Em 2026-12-22, duas buscas pequenas no Render trouxeram 4 vagas cada, com 3 avisos de "ir mais devagar" (429) recuperados. O uso diário não foi testado.

## Options
| Option | Pros | Cons |
|---|---|---|
| Render grátis | Roda o robô atual, sem proibição expressa | Dorme, apaga o disco, sem garantia para produção |
| Vercel | Mais rápida nos testes | Proíbe scrapers: a conta pode ser suspensa, com os outros projetos |
| PC do usuário | Menor chance de bloqueio | Exige o PC ligado |
| Robô com IA ou automação de tela | Lida com páginas que mudam | Mais lento, mais frágil e com custo, sem necessidade na v1 |

## Decision
Manter o robô em Node, como serviço web grátis no Render, chamado pela API.

## Consequences
- O [Render grátis](https://render.com/docs/free) dorme após 15 min sem receber pedidos. Cada lote precisa terminar antes disso.
- Nada fica no disco do robô. Tudo o que importa vai para o banco, pela API.
- O robô recebe só cargo, nível, cidade e modelo de trabalho, nunca nome ou e-mail. Os pedidos entre API e robô exigem um segredo.
- O Render pode suspender um serviço grátis com volume incomum de tráfego. Buscar uma vez para todos reduz esse risco.
- Se o LinkedIn bloquear, Gupy e sites de empresas continuam: a falha de uma fonte não derruba as outras.
