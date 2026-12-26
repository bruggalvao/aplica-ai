# Plan APAI-47 — Toque duplo não dispara dois pedidos

Spec: `specs/001-emenda-sem-email.md` (link de nova senha gerado pelo dono) · Jira: [APAI-47](https://projectsbgg.atlassian.net/browse/APAI-47) · Branch: `fix/APAI-47-toque-duplo` · Base: `origin/main` depois da APAI-39 (escrito sobre `1548b5f`) · Só portal · Risco baixo

Versão de 2026-12-25.

## Goal

Um toque, ou um toque duplo rápido, faz sempre um pedido só, em qualquer botão que use a trava comum.

## Diagnóstico

**A falha é da tela. O teste está certo.** A trava (`frontend/src/lib/um-por-vez.ts`) só vale enquanto o pedido está no ar. Se a API responde antes do segundo toque, a trava já abriu e o segundo toque vira outro pedido.

O registro da falha no GitHub mostra isso:

| Momento | O que aconteceu |
|---|---|
| 0 ms | 1º pedido sai |
| 19 ms | 1ª resposta chega e a trava abre |
| 33 ms | 2º pedido sai |

Não são dois efeitos do React: os pedidos saem um depois do outro, cada um com seu toque.

**Por que é raro:** com nenhum link aberto, o cartão "Link de nova senha pronto" empurra o botão uns 88 px para baixo, e o segundo toque costuma cair fora dele. **Com um link já aberto, nada se move** e o segundo toque acerta o botão de novo.

**Efeito para o dono:** dois links gerados, e só o último vale. Nas medições, a tela sempre terminou com o último, que é o válido. O risco é copiar o primeiro no instante entre as duas respostas.

**Medido no WebKit com o iPhone simulado,** com o segundo toque logo depois de o botão destravar, 22 vezes em cada versão:

| Versão | Pedidos em dobro |
|---|---|
| Código de hoje | 10 de 22 |
| Com a correção abaixo | 0 de 22 |

Repetir o teste atual não basta como prova: 40 toques duplos seguidos no iPhone deram 40 pedidos únicos, mesmo com a falha no código.

## Success criteria

- [ ] Um segundo toque a menos de 500 ms do primeiro não faz nada, mesmo que a resposta já tenha chegado.
- [ ] Vale com e sem cartão de link aberto, e também para "Gerar convite", "Cancelar convite", "Bloquear", "Desbloquear" e "Salvar perfil".
- [ ] Depois de 500 ms e com a resposta recebida, o botão funciona de novo.
- [ ] Enquanto o pedido está no ar, continua como hoje: botão travado, por quanto tempo durar.
- [ ] O foco volta para o mesmo lugar de hoje.
- [ ] Os testes novos falham no código de hoje e passam no corrigido. A PR mostra as duas saídas.
- [ ] "o dono gera, copia e fecha o link de nova senha" passa em todas as repetições da seção Estabilidade.

## Files to read first

- `frontend/src/lib/um-por-vez.ts`
- `frontend/src/telas/Convidados.tsx` (3 usos) e `Perfil.tsx` (1 uso). A APAI-39 pode ter criado outro
- `frontend/src/testes/convidados.test.tsx`, `perfil.test.tsx`
- `frontend/e2e/convidados.e2e.ts` (linhas 40 e 200 a 233), `e2e/perfil.e2e.ts` (linha 79)

## Decisões

1. **Corrigir em `useUmPorVez`,** e não em cada tela. Além de "pedido no ar", ele passa a ignorar o toque que chega a menos de 500 ms do último toque aceito:

   ```ts
   /** Dois toques com menos que isto entre eles são um toque duplo. */
   const TOQUE_DUPLO = 500

   const ultimo = useRef(-Infinity)

   // no começo de rodar():
   const agora = performance.now()
   if (ocupado.current || agora - ultimo.current < TOQUE_DUPLO) return
   ultimo.current = agora
   ```

2. **O tempo conta do toque, não da resposta.** Resposta lenta não ganha espera extra.
3. **O botão não fica apagado nesses 500 ms.** O toque a mais é só ignorado. Deixar `disabled` por mais tempo atrapalharia a volta do foco.
4. **`performance.now()`, não `Date.now()`:** o relógio do aparelho pode ser ajustado no meio.
5. **"Link de nova senha" e "Bloquear" da mesma pessoa dividem a trava,** como hoje. Trocar de um para o outro em menos de 500 ms é ignorado. É aceitável: ninguém lê o link e decide bloquear nesse tempo.

**Recusado:**

- atrasar a resposta simulada no teste: esconde a falha;
- trocar `dblclick` por `click`: enfraquece o teste;
- usar a contagem de cliques do navegador (`event.detail`): não há garantia de que o toque no iPhone a preencha;
- ligar `retries` no Playwright: esconde a falha.

## Testes que precisam mudar

Com a correção, 6 testes de `convidados.test.tsx` falham, porque fazem duas ações legítimas no mesmo instante:

1. bloquear tira da tela o link da pessoa
2. com 404, mostra o texto da API, tira o link antigo e recarrega a lista
3. com 409, o equivalente ao anterior
4. gerar de novo para a mesma pessoa troca o link e recomeça o cartão
5. sem resposta, pede para gerar de novo
6. um bloqueio sem resposta, que pode ter valido, tira da tela o link da pessoa

**A única mudança permitida é deixar passar o tempo entre as duas ações.** Avançar só o relógio de `performance`, por uma função do próprio arquivo de teste (por exemplo `passarToqueDuplo()`), sem espera de verdade. Nenhuma verificação sai nem afrouxa. A PR lista os 6. Se aparecer um sétimo, explicar o motivo nela.

## Steps

1. **Testes primeiro, com a trava de hoje.** Novo `src/testes/um-por-vez.test.tsx`, com um botão simples:
   - resposta já chegou e novo toque em seguida: 1 pedido;
   - 499 ms: 1 pedido. 500 ms: 2 pedidos;
   - resposta de 3 s, com toque no meio: 1 pedido;
   - ação que dá erro: a trava abre, e o toque depois de 500 ms funciona.
2. Em `convidados.test.tsx`, com resposta imediata e dois toques seguidos: link de nova senha **com o cartão já aberto**, "Gerar convite", "Cancelar convite", "Desbloquear". Em `perfil.test.tsx`: "Salvar perfil".
3. **No navegador,** novo teste em `e2e/convidados.e2e.ts`, nas três telas (computador, iPhone e Android): "um segundo toque logo depois da resposta não gera outro link". O segundo toque sai de dentro da página, para não depender da velocidade do Playwright:

   ```ts
   await gerar.evaluate(async (botao: HTMLButtonElement) => {
     botao.click()
     while (!botao.disabled) await new Promise((r) => setTimeout(r))
     while (botao.disabled) await new Promise((r) => setTimeout(r))
     botao.click()
   })
   ```

   Rodar com o cartão fechado e com ele aberto, esperando mais de 500 ms entre uma rodada e outra. Se a primeira espera puder perder o instante em que o botão trava, observar o atributo com `MutationObserver` antes do primeiro toque. Limite curto, para falhar em vez de travar.
4. Rodar e guardar a falha. Aplicar a decisão 1. Rodar de novo.
5. Ajustar os 6 testes acima.
6. Rodar todas as verificações do portal, a estabilidade e copiar este plano para `plans/APAI-47.md`.

## Estabilidade no WebKit (iPhone)

Meta: **zero falha**, com `retries: 0`. Uma falha que seja reabre o diagnóstico.

```
npx playwright test convidados --project=iphone --grep "link de nova senha|segundo toque" --repeat-each=50
npx playwright test convidados perfil acesso --project=iphone --repeat-each=5
npx playwright test convidados perfil --project=computador --project=android --repeat-each=5
```

- Conferir antes com `--list` que o filtro pegou os testes esperados.
- Dividir com `--shard` se passar de um minuto por parte, sem sobrecarregar o computador: máquina lenta estica o intervalo e estraga a medida.
- No GitHub, os cinco checks verdes. Rodar de novo o check das telas mais duas vezes no mesmo commit, também verdes.

## Proibido

- Apagar, pular ou afrouxar teste. Os `dblclick` atuais ficam.
- Mexer na API: gerar um link novo continua cancelando o anterior.

## Out of scope

- **Entrar com senha errada** (`estado/envio.ts`) tem outra trava, que também abre quando a API recusa. Pela leitura do código, um toque duplo poderia contar duas tentativas erradas. Não foi testado. Se o PM quiser, vira outro cartão.
- A espera de 200 ms na simulação de `e2e/api.ts` pode ficar: o teste novo cobre a resposta rápida.

## Risk

- **Limite conhecido:** dois toques com mais de 500 ms entre eles contam como duas intenções.
- **@Reviewer:** conferir que nos 6 testes só o tempo mudou.
- **@Tester:** com um link já aberto, tocar duas vezes rápido em "Link de nova senha" e ver um pedido só. Repetir em "Desbloquear" e "Salvar perfil".
- **Falta verificar em iPhone de verdade.** Tudo aqui foi medido no WebKit simulado.
- **@Documenter:** nada em `docs/DESIGN.md`, a não ser que ele descreva a trava dos botões.
- **Desfazer:** reverter a PR. Sem banco, sem API.
