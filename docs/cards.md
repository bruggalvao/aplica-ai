# Padrão oficial dos cards do FastApply

Toda pessoa, agente ou automação que criar um card do FastApply deve seguir este padrão, inclusive ao usar a CLI ou a API do GitHub. Cada card é uma issue do repositório vinculada ao [quadro FastApply](https://github.com/users/lucasmarujo/projects/3).

## Escolha uma categoria

Comece o título com **um único prefixo**, seguido de um espaço, um verbo no infinitivo e o resultado esperado. Use a grafia exata da segunda coluna na label da issue, no campo **Squad** do formulário e no campo **Squad** do Project.

| Prefixo | Label e Squad | Quando usar | Exemplo de título |
|---|---|---|---|
| `[IA]` | `IA` | Robô, automação de candidaturas, currículo e Mentor | `[IA] Enviar o currículo pelo Gmail` |
| `[Frontend]` | `Frontend` | Portal, telas e interação com a pessoa | `[Frontend] Mostrar entrevistas na Agenda` |
| `[Backend]` | `Backend` | API, contratos, dados e MCP | `[Backend] Salvar entrevistas por candidatura` |
| `[Devops]` | `Devops` | Infraestrutura, CI, ferramentas e decisões gerais do projeto | `[Devops] Subir o ambiente com Docker Compose` |

Os prefixos antigos `[Robô]`, `[Portal]`, `[API]`, `[Projeto]` e `[Decisões]` ficam fora do padrão. Use **Devops** com essa capitalização. Essa categoria reúne trabalho comum aos três squads.

Classifique pela entrega. Por exemplo, para integrar o Google Agenda, a sincronização na API fica em [Backend #35](https://github.com/lucasmarujo/FastApply/issues/35) e os controles no portal ficam em [Frontend #38](https://github.com/lucasmarujo/FastApply/issues/38). Quando houver entregas independentes, crie um card por entrega e vincule as dependências.

## Crie a issue

Pesquise as [issues existentes](https://github.com/lucasmarujo/FastApply/issues) para evitar duplicação. Abra o formulário [Tarefa](https://github.com/lucasmarujo/FastApply/issues/new?template=tarefa.yml) e substitua `[Squad]` pelo prefixo escolhido. Pela CLI ou API, reproduza os mesmos campos do [formulário](../.github/ISSUE_TEMPLATE/tarefa.yml) no corpo da issue, na mesma ordem.

| Campo | Como preencher |
|---|---|
| Squad | A categoria escolhida, sem colchetes. |
| Tipo | Funcionalidade, Melhoria, Correção de bug, Tarefa técnica ou Pesquisa. |
| Prioridade | P0 urgente, P1 próxima, P2 normal ou P3 baixa. |
| Tamanho | P até 1 dia, M de 2 a 3 dias ou G acima de 3 dias. |
| Contexto | Explique o problema e quem é afetado. Para bugs, inclua como reproduzir. |
| Objetivo | Escreva “Como …, quero …, para …”. |
| Escopo | Separe o que entra e o que fica de fora. |
| Critérios de aceite | Use caixas de seleção com resultados verificáveis. Cubra sucesso, falha e limites aplicáveis no formato “Dado …, quando …, então …”. |
| Notas técnicas | Indique contratos, arquivos e decisões relevantes, quando houver. |
| Dependências | Cite as issues que bloqueiam ou são desbloqueadas e as decisões pendentes. Se estiver livre, escreva “Nenhuma”. |
| Definição de pronto | Mantenha a lista do formulário sobre aceite, testes, documentação, segurança e entrega na `main`. |

Use exemplos fictícios. Nunca publique dados pessoais, senhas, tokens ou credenciais em descrições, comentários ou evidências.

## Confira no GitHub Projects

Antes de terminar a criação, abra a issue e o quadro e confira os dois.

- [ ] O título segue a tabela e usa apenas um prefixo.
- [ ] A issue tem uma única label de categoria. Ela coincide com o prefixo sem colchetes e com **Squad** na issue e no quadro.
- [ ] O card aparece no projeto FastApply. **Prioridade** e **Tamanho** coincidem com os valores da issue.
- [ ] As dependências entre issues estão vinculadas no GitHub na direção correta. Se B precisa de A, B fica bloqueada por A.
- [ ] O status é **Backlog** se faltam detalhes, decisões ou entregas. Use **Pronta** quando os critérios estiverem escritos, as dependências resolvidas e o desenvolvimento puder começar sem esclarecimentos.

O [fluxo de trabalho](../PRODUTO.md#fluxo-de-trabalho) descreve as etapas seguintes e inclui um exemplo de card preenchido.
