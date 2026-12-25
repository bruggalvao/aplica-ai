# ADR 0011 — Lista de cargos em um arquivo do código

Status: Proposed · Date: 2026-12-24 · Jira: a criar

## Context
- A pessoa escolhe cargos de uma lista pronta, e cada cargo tem nomes parecidos que a busca procura (spec 003, item 1).
- O usuário decidiu em 2026-12-24: sem tela para administrar a lista na v1.
- Mudar um nome muda o que a busca pede aos sites, e o LinkedIn limita quem busca demais.

## Options
| Option | Pros | Cons |
|---|---|---|
| Arquivo no código da API | Testado e revisado em PR, igual em todo ambiente, sem banco | Mudar um cargo exige publicar |
| Tabela no banco | Muda sem publicar | Sem tela, viraria comando à mão em produção; dev e produção podem divergir |
| Lista no portal | Mais simples para a tela | A busca não a enxerga, e a API não consegue conferir |

## Decision
Um arquivo na API, embutido no programa, com código fixo, nome, área e nomes parecidos. O perfil guarda o código do cargo da lista e o texto do cargo escrito à mão.

## Consequences
- Acrescentar um cargo ou um nome é um PR pequeno, e vale na próxima busca para todos que já o escolheram.
- Um código nunca é apagado nem reaproveitado. Cargo aposentado some da lista e continua válido em quem o tem.
- Se um dia houver tela de administração, a lista vai para o banco com os mesmos códigos, e os perfis não mudam.
