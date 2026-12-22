# Ideia para depois: um segundo Coder

**Situação em 2026-12-22:** não criado. A decisão foi começar com um Coder só e rever depois.

## Para que serve

Hoje um só Coder programa. A ordem das tarefas já permite duas frentes (`plans/APAI-1-tarefas.md`), então um segundo Coder faria as duas ao mesmo tempo: uma na API, outra nas telas.

| | Um Coder | Dois Coders |
|---|---|---|
| Como anda | Adianta a próxima tarefa enquanto a anterior está em revisão | Duas tarefas em programação ao mesmo tempo |
| Ganho | Menor | As tarefas que faltam cabem em 5 rodadas, e não numa fila de uma em uma (conta de ordem, não de dias) |
| Custo | Atual | Gasta mais do plano de uso |

## O que precisa estar valendo

- Cada tarefa na própria worktree, com seu próprio PR. Sem isso um atrapalha o outro.
- Cada um com banco de teste e portas próprios, porque os testes rodam no mesmo computador.
- Contrato da API definido no plano antes de começar.
- Quem entra por último se atualiza com a `main` e repete os testes.
- No máximo duas tarefas em programação, para a revisão não virar fila.

## Riscos

- Conflito no contrato da API, no banco ou na mesma tela.
- O OpenBot limita quantas chamadas automáticas entre agentes um pedido seu gera. Com duas frentes esse limite chega mais cedo e o trabalho pausa até você mandar continuar.
- O computador precisa ficar ligado e rodando tudo.

## Quando rever

- O Coder virar a parte mais lenta (tarefas prontas esperando para começar), ou
- a busca de vagas virar tarefas e houver duas partes grandes e separadas.

Para criar: pedir ao Project Manager "cria o segundo Coder".
