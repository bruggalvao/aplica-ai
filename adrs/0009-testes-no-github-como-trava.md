# ADR 0009 — Testes no GitHub como trava da main

Status: Accepted · Date: 2026-12-22 · Jira: APAI-25 · Substitui: [0008](0008-testes-locais-depois-github.md)

## Context
- A conta do GitHub foi desbloqueada, e os quatro workflows passaram ao serem rodados de novo. O motivo da exceção do 0008 acabou.
- Os workflows só rodam quando a própria pasta muda. Se a `main` exigir uma verificação que não rodou, o GitHub fica esperando para sempre, e um PR de documento nunca entra.
- Três verificações se chamam `verificar`. A trava reconhece a verificação pelo nome, então nomes repetidos são ambíguos.
- A proteção da `main` exige PR, mas não exige testes e não vale para o dono da conta. Todos os agentes usam essa conta.
- O repositório é público, e o GitHub Actions é gratuito nesse caso.

## Options
| Option | Pros | Cons |
|---|---|---|
| Rodar todas as verificações em todo PR | Simples, sem lógica para errar, pega efeito de uma pasta em outra | PR de documento espera cerca de 3 minutos |
| Detectar as pastas e pular o resto | PR de documento mais rápido | Mais um workflow para manter; um erro nele libera código sem teste |
| Uma verificação final que resume as outras | A trava conhece um nome só | Exige juntar os quatro workflows; o resumo pode passar com algo pulado |

## Decision
Todo PR e todo commit na `main` rodam as cinco verificações, sem filtro de pasta: `Portal`, `Telas do portal`, `API`, `Robô` e `Repositório`. A `main` só aceita PR com as cinco verdes e atualizado com ela, inclusive do dono da conta, sem aprovação humana.

## Consequences
**Fica mais fácil**
- "CI verde" volta a ser prova de teste, como pedem as regras da fábrica. A lista de testes rodados no PC deixa de substituir o CI.
- Todo commit da `main` tem resultado, o que o Render e a Vercel precisam para publicar só depois dos testes. Ligar isso fica para a tarefa de publicação, junto com as dúvidas que o 0008 deixou sobre a Vercel sem domínio próprio.

**Fica mais difícil**
- Quando um PR entra, os outros abertos precisam ser atualizados e testados de novo.
- Uma falha de segurança nova em uma dependência da API deixa a verificação `API` vermelha em todos os PRs, até ser corrigida. É desejado: corrija primeiro.
- Se o GitHub Actions sair do ar, nada entra na `main` até ele voltar.

**Cuidados**
- Não ponha filtro de pasta nem condição que pule uma verificação exigida: com filtro, o PR trava; com condição, uma verificação pulada conta como aprovada.
- Mudou o nome de uma verificação? A trava precisa mudar junto, na hora de juntar o PR. O nome antigo nunca mais aparece, e tudo trava.
- Teste instável se corrige. Não se repete até passar nem se tira da lista.
- O dono da conta ainda pode desligar a proteção nas configurações. Só com o OK do usuário, registrado no Jira.
