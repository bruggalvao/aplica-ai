# Plan APAI-46 — Arrastar o cartão, com tutorial

Spec: `specs/004-vagas-e-triagem.md` (critérios 4 e 5) · Jira: [APAI-46](https://projectsbgg.atlassian.net/browse/APAI-46) · Branch: `feat/APAI-46-arrastar` · Base: `origin/main` em `9699f77` (APAI-44 já juntada) · Portal e uma linha do CI · **`risk:high`**

Versão de 26/12/2026. Substitui o rascunho de 25/12. "Medido" quer dizer ensaiado numa cópia descartável da `main`, com o iPhone e o Android simulados do Playwright.

**Ajuste de 26/12, com o PR #34 aberto:** entrou a exceção "Limite de tempo do check", e o risco passou de médio para alto por causa dela.

## Goal

No celular, a pessoa favorita arrastando o cartão para a direita, descarta arrastando para a esquerda, e aprende isso uma vez.

## Success criteria

- [ ] **Critério 4:** só no toque e até 1023 px. Direita favorita e o cartão volta. Esquerda descarta e o cartão sai. Os dois com "Desfazer".
- [ ] **Critério 4:** vale com 110 px ou com gesto rápido. Antes disso o cartão volta e nada muda.
- [ ] **Critério 4:** rolar tem prioridade, e gesto que começa na borda é ignorado.
- [ ] **Critério 5:** o tutorial aparece uma vez por aparelho, só com vaga na lista e só onde o gesto existe. Fecha em "Entendi", fora ou com Esc.
- [ ] Tocar continua abrindo a vaga, mesmo com o dedo tremendo. Arrastar não abre a vaga nem o site.
- [ ] Se salvar falhar, ou sem internet, o cartão volta ao lugar e a pessoa é avisada.
- [ ] Com "reduzir movimento", tudo funciona sem animação.
- [ ] Testes escritos antes. Nenhum teste atual sai ou afrouxa.

## Files to read first

- `docs/DESIGN.md` (Arrastar, Tutorial de arrastar, Vazio) e `docs/visuals/favoritar-candidatar/`: `arrastar-*`, `tutorial*`, `favoritas-vazia*`, `estilo.css`. O campo de busca que aparece neles ficou fora da v1.
- `frontend/src/telas/Vagas.tsx`, `telas/vagas/Lista.tsx`, `Cartao.tsx`, `Candidatar.tsx`, `Marcas.tsx`
- `estado/marcas.ts` (`favoritar`, `descartar`), `estado/sessao.ts` (`esquecerDados`), `estado/aparencia.ts` (preferência do aparelho), `estado/pergunta.ts`
- `componentes/Pergunta.tsx`, `componentes/fluid/morph-dialog/MorphDialog.tsx`, `lib/um-por-vez.ts`
- `frontend/e2e/api.ts`, `vagas.e2e.ts`, `marcas.e2e.ts`, `candidatar.e2e.ts`

## Onde fica cada parte

| Arquivo | O quê |
|---|---|
| `lib/gesto.ts` (novo) | `decidirGesto` e os números. Sem React |
| `estado/tutorial.ts` (novo) | Ler e gravar a marca do aparelho |
| `telas/vagas/Arrastavel.tsx` (novo) | O arraste e a faixa em volta do `Cartao`, que não muda por dentro |
| `telas/vagas/Tutorial.tsx` (novo) | A janela e os dois exemplos |
| `Lista.tsx`, `Vagas.tsx` | Ligar as partes e o texto de Favoritas vazia |

## Decisões

### O gesto

1. **Usar o arraste do `motion`,** já instalado e carregado por `domMax`: `drag="x"`, `dragDirectionLock`, `dragSnapToOrigin`, `dragMomentum={false}`. Nenhuma biblioteca nova.
2. **Começo controlado:** `dragListener={false}` e `useDragControls`. Só começa se tudo isto valer:
   - `pointerType` é `touch`. Mouse e caneta não arrastam.
   - `isPrimary` é verdadeiro. **Sem isso, encostar um segundo dedo no cartão conclui o gesto e marca a vaga com o primeiro dedo ainda na tela (medido).**
   - O dedo está a pelo menos **24 px** das bordas esquerda e direita da tela.
3. **`touch-action: pan-y pinch-zoom` e `user-select: none` no cartão, só até 1023 px.** Com `dragListener={false}`, o `motion` não põe isso sozinho. Medido com toque de verdade no Android simulado: sem `touch-action`, o navegador cancela o gesto perto de 25 px. O `pinch-zoom` mantém o zoom com dois dedos.
4. **Largura:** `!matchMedia('(min-width: 1024px)').matches`, ouvido ao vivo. É a consulta que o portal já usa. **Não trocar por `max-width: 1023px`:** os testes de unidade simulam `matches: true` para qualquer consulta, e o tutorial abriria neles.
5. **`decidirGesto({ deslocamento, velocidade, cancelado })`** devolve `favoritar`, `descartar` ou `nada`:
   - 110 px ou mais;
   - ou gesto rápido: 500 px/s ou mais **e** pelo menos 40 px, no mesmo sentido;
   - voltando a 500 px/s ou mais no sentido contrário: `nada`, mesmo com 110 px. A pessoa desistiu.
6. **Gesto cancelado nunca marca.** Quando o navegador assume a rolagem, o `motion` chama `onDragEnd` como se a pessoa tivesse soltado. Olhar `event.type === 'pointercancel'`. Medido: uma rolagem em diagonal chega com 40 px e mais de 500 px/s, o bastante para descartar por engano.
7. **Barrar o clique só depois de 40 px de arraste,** na fase de captura e no cartão inteiro, inclusive "Candidatar". Zerar no próximo toque. **Não barrar a partir de `onDragStart` nem de `onDirectionLock`:** o primeiro dispara com 3 px e o segundo com 10 px, e o toque de um dedo que treme deixaria de abrir a vaga (medido com 5, 9 e 13 px).

### O que acontece

8. **Só `favoritar(id, true)` e `descartar(id, …)` de `estado/marcas.ts`.** Nenhum caminho novo para gravar. Falha, números, aviso e "Desfazer" já vêm prontos. No descarte, passar `aoDesfazer` com o `focarCartao` que já existe em `Vagas.tsx`.
9. **Gravar na hora em que o dedo solta, nunca depois da animação.** Se a gravação esperasse, trocar de tela perderia o descarte, e trocar de conta poderia descartar na conta errada.
10. **Direita em vaga já favorita:** o cartão volta e nada é pedido. A faixa mostra o coração e "Favorita", a palavra da etiqueta.
11. **Favoritar pelo gesto não tira a etiqueta "Nova".** A pessoa não abriu a vaga.
12. **Saída do descarte:** o cartão desliza para a esquerda e o espaço fecha, em cerca de 200 ms. Usar `AnimatePresence initial={false}` na lista e passar por `custom` o `id` que saiu pelo gesto. Os outros cartões somem na hora, como hoje. O `<li>` declara também a posição de repouso (`x: 0`, altura automática), para o cartão voltar inteiro se a API recusar no meio da saída (medido).
13. **Sem internet, `descartar` devolve `false`:** nesse caso, não marcar o cartão como saindo.
14. **Faixa atrás do cartão,** visível só com ele fora do lugar: lilás com coração e "Favoritar" à esquerda; `texto-principal` com X e "Descartar" à direita. Com `aria-hidden`: quem usa leitor de tela tem os botões da vaga aberta.

### O tutorial

15. **`MorphDialog`,** com a mesma moldura de `Pergunta.tsx` (compartilhar as classes, não copiar). Conteúdo do desenho: "Arraste para escolher", os dois exemplos, "Há botões para isso dentro de cada vaga." e "Entendi", que recebe o foco.
16. **Aparece quando tudo isto é verdade:** abaixo de 1024 px, `(any-pointer: coarse)`, ao menos um cartão visível, nenhuma vaga aberta, nenhuma pergunta na tela (a de `Vagas.tsx` **e** a de `usePergunta`) e ainda não visto. Se faltar algo, espera sem se gastar. Não usar `navigator.maxTouchPoints`: vem 0 no iPhone simulado.
17. **Toque duplo:** ignorar o fechamento nos primeiros `TOQUE_DUPLO` (500 ms), porque a janela pode surgir embaixo de um dedo que já ia tocar na lista. Em "Entendi", usar `engolirSegundoToque`, para o segundo toque não abrir a vaga de baixo.
18. **Os exemplos se mexem uma vez,** em CSS, e param na posição do desenho. Com "reduzir movimento", já aparecem nela.
19. **Favoritas vazia:** até 1023 px, "Na lista, arraste uma vaga para a direita." No computador, "Abra uma vaga e clique em Favoritar."

### A marca no aparelho e a troca de conta

20. **Chave `aplicaai:tutorial-arrastar`, valor `1`, no `localStorage`, com `try`.** Gravada ao fechar, por qualquer dos três jeitos. Se o navegador não deixar guardar, vale na memória até recarregar.
21. **Ela é do aparelho, como manda o critério 5, e não entra em `esquecerDados()`.** A regra do `AGENTS.md` vale para dado de conta e dado pessoal, e a marca não é nenhum dos dois: é um valor fixo, sem `id`, e-mail ou vaga. É o mesmo caso de tema e barra em `estado/aparencia.ts`. Deixar esse motivo num comentário no arquivo.
22. **O que acontece em cada caso:**

    | Situação | Marca | Tutorial |
    |---|---|---|
    | Sair e entrar de novo | fica | não volta |
    | Outra conta no mesmo aparelho | fica | não aparece para ela |
    | Excluir a conta | fica | não volta |
    | A conta muda com a janela aberta | não é gravada | some com a tela e aparece para a próxima conta |
    | Outro aparelho, ou dados do navegador apagados | não existe | aparece |

    `apagarPerfilDoAparelho` só apaga `aplicaai:perfil*`: não mudar.
23. **O que é da conta continua saindo com ela:** cartão, favorita, descarte e aviso já zeram em `esquecerDados()`. O arraste não guarda nada fora do componente.

### Limite de tempo do check

24. **Única mudança permitida em `.github/`:** em `.github/workflows/frontend.yml`, no job `telas` (`Telas do portal`), uma linha:

    ```diff
       telas:
         name: Telas do portal
         runs-on: ubuntu-latest
    -    timeout-minutes: 10
    +    timeout-minutes: 20
    ```

    O job `verificar` (`Portal`) continua em 10. Nada mais muda: nomes, gatilhos, passos, permissões, processos, repetição e proteção da `main`.
25. **Por quê:** o limite serve para parar um check travado, e aqui ele corta testes que estão andando.
    - `main` em `9699f77`: 435 testes em 8,0 min, mais cerca de 45 s de preparação.
    - `5424db2` e `a75522c`: 531 testes, cancelados aos 10 min com pelo menos 400 terminados e nenhuma falha até ali. Encurtar o arquivo não bastou.
    - Estimativa para a suíte inteira: cerca de 12 min. Com 20 sobra folga para a variação do GitHub, e um check travado ainda para sozinho.
    - O plano da APAI-23 já previa aumentar esse limite quando a medição passasse de 5 min.
26. **Se passar de 15 min num PR futuro, não aumentar de novo:** dividir o check ou medir mais processos, em tarefa própria.

## Steps

1. **`decidirGesto`, testes primeiro:** 109 e 110 px, 499 e 500 px/s, 39 e 40 px, volta rápida, cancelado com 200 px, os dois lados.
2. **Marca e condições do tutorial, testes primeiro:** cada condição faltando, `localStorage` que falha e todas as linhas da tabela da decisão 22.
3. **`Arrastavel`,** com faixa, retorno, saída e clique barrado.
4. **Tutorial** e texto de Favoritas vazia.
5. **`tutorialVisto(page)` em `e2e/api.ts`,** com `addInitScript`. Chamada de propósito em `vagas`, `marcas` e `candidatar`, os três arquivos que têm vaga na lista. Não esconder o tutorial dentro de `simularVagas`: um teste novo tem que vê-lo por padrão.
6. **`e2e/arrastar.e2e.ts`:**

   | O que | Como | Onde |
   |---|---|---|
   | Direita, esquerda, antes do limite, rápido, borda, já favorita, segundo dedo, `pointercancel`, API recusando durante a saída, sem internet, "Desfazer" | eventos de ponteiro criados na página | iPhone e Android |
   | Rolar na vertical e na diagonal, toque tremido de 5, 9 e 13 px, arraste que começa em "Candidatar" | toque de verdade, `Input.dispatchTouchEvent` | Android |
   | Tutorial: três jeitos de fechar, recarregar, outra conta, lista vazia, vaga aberta direto pelo endereço | navegador | iPhone e Android |
   | Mouse não arrasta e o tutorial não aparece | navegador | computador |
   | Faixa e tutorial cabem em 320, 360 e 390 px, nos dois temas, com 44 px em "Entendi" | navegador | iPhone e Android |

7. Repetir `arrastar.e2e.ts` com `--repeat-each=10` no iPhone e no Android, sem falha. Não rodar junto com os testes de unidade: com carga, cinco deles passaram do tempo no ensaio e passaram sozinhos depois.
8. Verificações do portal, os cinco checks e este plano copiado para `plans/APAI-46.md` no PR. Capturas da faixa e do tutorial para o Designer.
9. **Limite do check:** a linha da decisão 24 num commit só dela, com o selo `risk:high` e o motivo no corpo do PR. Anotar ali, do log do GitHub, a duração e quantos testes rodaram, passaram e foram pulados.

## Testes atuais que mudam

- `vagas.e2e.ts`, `marcas.e2e.ts` e `candidatar.e2e.ts` passam a chamar `tutorialVisto`.
- `vagas.test.tsx:459` confere o texto antigo de Favoritas vazia e troca para o novo.

No ensaio, sem trocar esse texto, os 661 testes de unidade passaram com o cartão arrastável e o tutorial ligados.

## Proibido

- `preventDefault` em `touchmove`: trava a rolagem no iPhone.
- Ação que só exista pelo gesto.
- Vibração, som ou alças no cartão: não estão no desenho.
- Mexer em `estado/marcas.ts`, na API ou na configuração dos testes.
- Mexer em `.github/` além da linha da decisão 24.
- Aumentar o tempo limite **de um teste** ou ligar repetição para ele passar. A decisão 24 muda só o limite do job inteiro.
- Tirar ou pular teste para caber no tempo.
- Produção, Neon, porta 5432 e qualquer coisa do FastApply.

## Out of scope

- Arrastar em Candidaturas ou na vaga aberta.
- Rever o tutorial pelo Perfil.
- Arrastar com mouse em janela estreita.
- Desenhos 13 a 17 (Vagas vazia ou com falha) e os demais itens que sobraram da APAI-44.

## Risk

**Alto (`risk:high`)** só pela regra do `AGENTS.md`: todo PR que muda `.github/` é. O risco do app continua médio: o gesto grava direto, mas tudo tem "Desfazer".

- **Aparelho de verdade:** o simulador não prova o "voltar" pela borda nem a disputa com a rolagem no iPhone. Conferir em iPhone e Android antes de publicar.
- **@Designer, confirmar na revisão:** os números que a spec não dá (24 px de borda, 500 px/s com 40 px) e a palavra "Favorita" na faixa de quem já é favorita. Não trava o começo.
- **@Reviewer e @Security, no log do check `Telas do portal`:** a etapa terminou sozinha, sem falha nem cancelamento; o total é o esperado (531, se nenhum teste entrar ou sair); os pulados são só os de `arrastar.e2e.ts` que não valem para aquele aparelho; os 435 que já existiam rodaram. No diff de `.github/`, uma linha só.
- **@Reviewer:** `isPrimary`, `pointercancel`, clique barrado só depois de 40 px e gravação na hora de soltar.
- **@Tester:** rolagem rápida em diagonal numa lista longa, dedo tremendo e troca de conta no meio do arraste.
- **@Security:** a chave nova não tem dado pessoal e sobrevive à saída de propósito.
- **`docs/DESIGN.md`:** os números entram junto com o texto que já espera o OK do usuário, fora deste PR.
- **Desfazer:** reverter o PR. Os botões da vaga aberta continuam.
