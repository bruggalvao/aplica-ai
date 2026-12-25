# ADR 0012 — Uma vaga para todos, entregue a cada pessoa

Status: Proposed · Date: 2026-12-24 · Jira: a criar

## Context
- A mesma vaga serve a várias pessoas, e a busca é feita uma vez para todas (ADR 0005).
- Marcas e notas são de cada pessoa. Ninguém vê as de outra, nem o dono.
- Vaga sem marca sai em 30 dias; candidatura fica (`docs/discovery/04-data.md`).
- O perfil muda com o tempo, e a lista da pessoa não pode mudar sozinha por isso.

## Options
| Option | Pros | Cons |
|---|---|---|
| Vaga única e uma linha por pessoa que a recebeu | Descrição guardada uma vez; quem não recebeu não acessa; a lista é estável | A busca precisa criar as linhas |
| Vaga única, e a lista calculada pelo perfil a cada leitura | Sem linhas a mais | Mudar o perfil esconde vagas antigas; regra de combinar repetida na API; mais lento |
| Uma cópia da vaga por pessoa | Isolamento simples | Repete descrições grandes e enche o banco grátis |

## Decision
A tabela `job` guarda a vaga uma vez. `account_job` tem uma linha por pessoa que a recebeu, criada pela busca, e guarda vista, favorita, descartada e nota. A candidatura copia a vaga.

## Consequences
- O acesso se resume a uma pergunta: existe a linha desta pessoa? Sem ela, a resposta é 404.
- Mudar o perfil só afeta as próximas buscas.
- A candidatura continua legível depois que a vaga sai do banco.
- A limpeza de 30 dias precisa olhar `account_job` e `application` antes de apagar uma vaga.
