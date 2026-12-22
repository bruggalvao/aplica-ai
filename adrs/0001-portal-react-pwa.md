# ADR 0001 — Portal em React, instalável como PWA

Status: Accepted · Date: 2026-12-22 · Jira: TODO (projeto ainda sem chave)

## Context
- O app precisa funcionar no celular e ser instalável no Android e no iPhone (`docs/discovery/03-scope.md`).
- O portal já existe em React 19, TypeScript, Vite e Tailwind, com layout de celular, manifesto e ícones.
- Aplicativo nativo de loja está fora do escopo. O custo precisa ser R$ 0.

## Options
| Option | Pros | Cons |
|---|---|---|
| Manter React + Vite, como PWA | Aproveita o que existe, um código só | No iPhone a instalação é manual |
| Trocar por Next.js | API e site no mesmo lugar | Reescrita sem ganho para o usuário |
| Aplicativo nativo | Melhor integração com o celular | Fora do escopo, segundo código para manter |

## Decision
Manter o portal atual e completar o que falta para ser um PWA. Ele fica na Vercel (plano Hobby).

## Consequences
- Falta criar: service worker, tela sem internet, instruções de instalação e o nome AplicaAi no manifesto.
- O service worker guarda só os arquivos do app, nunca respostas da API: são dados pessoais.
- O teste final é em aparelhos reais, um Android e um iPhone.
- O plano Hobby só permite uso pessoal e não comercial. Cobrar pelo app exige rever esta decisão.
