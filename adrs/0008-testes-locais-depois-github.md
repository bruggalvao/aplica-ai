# ADR 0008 — Testes no PC agora, GitHub Actions depois

Status: Superseded by [0009](0009-testes-no-github-como-trava.md) · Date: 2026-12-22 · Jira: TODO (projeto ainda sem chave)

## Context
- As regras da fábrica exigem CI verde para juntar mudanças (`rules/git-and-ci.md`).
- O repositório já tem 4 workflows do GitHub Actions, mas a conta está bloqueada por cobrança, e só o usuário resolve.
- A Vercel e o Render publicam a partir do GitHub.

## Options
| Option | Pros | Cons |
|---|---|---|
| Testes locais agora, GitHub Actions depois | Não trava o projeto, aproveita os workflows | Até lá, depende de disciplina |
| Esperar o desbloqueio | Sem exceção às regras | Projeto parado |
| Testar na Vercel e no Render | Não depende do GitHub | Os testes da API precisam de um banco |

## Decision
Por enquanto, os testes rodam no PC, com os comandos do `AGENTS.md`. O destino é o GitHub Actions testar e a Vercel e o Render publicarem.

## Consequences
**Enquanto a conta estiver bloqueada**
- Cada PR lista o que rodou, o resultado e o que não rodou. Essa lista substitui o "CI verde".
- Produção só é publicada à mão, com o OK do usuário. Nada é publicado sozinho a cada mudança na `main`.

**Quando for desbloqueada**
- Exigir os testes antes de publicar: "After CI Checks Pass" no [Render](https://render.com/docs/deploys) e [Deployment Checks](https://vercel.com/docs/deployment-checks) na Vercel.
- Antes disso, ajustar os workflows. Três têm uma tarefa com o mesmo nome (`verificar`), o que confunde a trava da Vercel. E eles só rodam quando a própria pasta muda: sem nenhum teste no commit, o Render não publica.
- Conferir se a trava da Vercel vale sem domínio próprio. A documentação só fala em domínios próprios.
- Remover a exceção de CI do `AGENTS.md`, com um novo ADR.
