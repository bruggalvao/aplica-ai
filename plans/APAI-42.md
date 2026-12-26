# Plan APAI-42 — Favoritar, descartar, desfazer e nota

Spec: `specs/004-vagas-e-triagem.md` (V3, V8, e a falha de rede dos Edge cases) · Tarefas: `plans/003-004-tarefas.md` · Jira: [APAI-42](https://projectsbgg.atlassian.net/browse/APAI-42) · Branch: `feat/APAI-42-marcas-na-vaga` · Base: `origin/main` depois da APAI-40 (escrito sobre `4348f7e`) · Só portal · Risco médio

Versão de 2026-12-25. A APAI-40 ainda não está na `main`: os nomes da loja e dos componentes dela vêm do plano. Se saírem diferentes, seguir o código.

## Goal

Na vaga aberta, a pessoa favorita, descarta e dá nota, e pode voltar atrás.

## Success criteria

- [ ] **V3:** Favoritar e Descartar só na vaga aberta. Favorita ganha etiqueta e continua na lista. Descartada some dos quatro filtros.
- [ ] **V3:** "Desfazer" fica 8 segundos e para de contar com foco ou mouse em cima.
- [ ] Descartar no celular volta à lista, no mesmo ponto. No computador, abre a próxima.
- [ ] **V8:** nota de 1 a 10, opcional. Tocar de novo na mesma limpa. Vaga com nota mostra "Sua nota 8" no cartão.
- [ ] Se salvar falhar, a tela volta ao que estava e avisa.
- [ ] Toque duplo não favorita e desfavorita, nem dá nota e limpa.
- [ ] Os números dos filtros e do menu acompanham cada marca.
- [ ] 360 px, toque de 44 px, dois temas, teclado e leitor de tela.

## Files to read first

- `docs/DESIGN.md` (Botão Favoritar, Nota, Aviso rápido, Vaga aberta), `docs/visuals/favoritar-candidatar/` (`vaga`, `vagas`, `desfazer`, `estilo.css`)
- `backend/api/openapi.yaml`: `/v1/jobs/{id}/favorite`, `/discard`, `/rating`, `VagaAberta`
- Da APAI-40: `estado/vagas.ts`, `telas/vagas/`, `lib/vaga.ts`, `simularVagas` em `e2e/api.ts`
- `componentes/Avisos.tsx`, `estado/loja.ts`, `index.css` (`#avisos`), `lib/um-por-vez.ts` (com a APAI-47), `estado/sessao.ts` (`comAMesmaConta`), `componentes/ui/Opcoes.tsx`

## Decisões

### Gravar as marcas

1. **Ações em `estado/marcas.ts`,** fora da loja: `favoritar(id, valor)`, `darNota(id, nota | null)`, `descartar(id)` e `devolver(id)`. Usam a loja de vagas e `comAMesmaConta`. Assim `vagas.ts` não importa `sessao.ts`, que já o importa.
2. **A tela muda na hora e a API confirma depois.** Para cada marca, guardar o último valor confirmado e o desejado. Falhou: volta ao confirmado.
3. **Vale a última intenção.** Um pedido por vez para cada vaga e marca. Se a pessoa mudar de ideia com o pedido no ar, o valor novo vai quando ele terminar. Nenhum toque se perde.
4. **Toque duplo:** `useUmPorVez` em Favoritar, em Descartar e **em cada número da nota, separado**. A ação dispara e não espera a resposta, então a trava é só a dos 500 ms. Trocar rápido de 7 para 8 continua valendo; dois toques no 8 são um.
5. **Sem resposta:** a marca pode ter sido salva. Voltar ao confirmado, avisar e reler a vaga uma vez. Se a leitura chegar, vale o que ela disser. Repetir o toque é seguro: as rotas aceitam repetição.
6. **Resposta antiga não apaga marca nova.** Lista ou vaga pedida antes da última gravação confirmada não muda as marcas daquela vaga.

### Lista e números

7. **Descartar não tira o item da memória:** o `id` entra em `foraDaLista`, na loja de vagas, e os cartões desse conjunto não são desenhados. Desfazer tira o `id` de lá, e o cartão volta ao mesmo lugar. "Mostrar mais" continua certo, porque `depois` aceita vaga descartada. Se ao desfazer a vaga não estiver na lista carregada, recarregar.
8. **Números:** uma função pura diz em quais filtros a vaga conta (`todas` sempre; `novas`, `favoritas` e `com_nota` conforme as marcas). A diferença entre antes e depois ajusta os totais, nunca abaixo de zero. Total desconhecido continua sem número.
9. **Desfavoritar em Favoritas, ou limpar a nota em Com nota, não tira o cartão** até trocar de filtro ou recarregar. É a mesma regra da etiqueta "Nova".

### Depois de descartar

10. **Celular:** fecha a vaga pelo caminho da APAI-40 (Voltar) e o foco vai para o cartão seguinte; sem ele, para o filtro.
11. **Computador:** abre a próxima vaga visível, trocando o endereço sem criar histórico. Voltar não cai na descartada. Sem próxima, fecha a vaga e o foco vai para o último cartão, ou para o filtro.
12. **Desfazer não muda a vaga aberta:** o cartão volta e recebe o foco.
13. **Vaga descartada aberta pelo endereço:** no lugar de "Descartar" aparece "Desfazer descarte".
14. **Vaga com candidatura** (`candidatura` não nula): sem "Descartar", porque a API recusa. O resto dessa tela é da APAI-44.

### Aviso com "Desfazer"

15. **`Avisos` continua um só, na mesma camada.** Com `desfazer`, ganha a forma do desenho: preto no claro, embaixo, 104 px acima da borda no celular e no canto direito no computador. Com vaga aberta no celular, sobe para não cobrir os botões. Os avisos sem ação ficam como estão, no topo e por 4,5 s: mudar a posição deles mexeria em Perfil e Convidados.
16. **Ele só aparece depois do 204,** e os 8 segundos contam daí. Não existe desfazer de algo que ainda não foi salvo.
17. **Pausa** com mouse em cima ou foco dentro, e continua de onde parou. Um aviso novo troca o anterior, como hoje.
18. **Descartou pelo teclado** (`event.detail === 0`): o foco vai para "Desfazer", que assim não some. Esc ou sair dele leva ao destino da decisão 10 ou 11. Sem isso, quem usa teclado não chega ao botão em 8 segundos.
19. **Erro é aviso no topo,** com `erro: true` e "!" no lugar do "✓".

### Nota

20. **Dez botões com `aria-pressed`,** num `fieldset`, como `Opcoes`. O desenho usa `radio`, mas rádio não se limpa ao tocar de novo e muda com as setas, o que gravaria uma nota a cada seta. O visual não muda.
21. **Escolhida não é só cor:** abaixo dos números, "Sua nota é 8. Toque de novo no 8 para limpar."

## Textos

| Situação | Texto |
|---|---|
| Descartou | "Vaga descartada" e "Desfazer" |
| Favoritou | "Vaga favoritada" e "Desfazer". Desfavoritar não avisa: o próprio botão desfaz |
| Botão Favoritar | sempre "Favoritar"; marcado, lilás com coração cheio e `aria-pressed` |
| Nota | título "Sua nota, se quiser dar uma" |
| Sem internet | "Você está sem internet. Nada mudou.", sem mandar pedido |
| Falha | "Não deu para favoritar.", "Não deu para tirar das favoritas.", "Não deu para descartar.", "Não deu para desfazer." ou "Não deu para salvar a nota.", com " Tente de novo." |
| 404 | "Esta vaga não existe mais." O cartão sai |
| 409 ao descartar | "Esta vaga já está em Candidaturas." O cartão sai |
| Favoritas vazia | além do texto da APAI-40: "Abra uma vaga e toque em Favoritar." No computador, "clique" |

401 segue o caminho que já existe, sem aviso a mais.

## Steps

1. **Testes primeiro, sem tela:** em quais filtros a vaga conta; confirmado e desejado com sucesso, recusa e sem resposta; duas mudanças com pedido no ar; leitura atrasada; troca de conta no meio.
2. `estado/marcas.ts` e `foraDaLista`.
3. **`Avisos`:** 8 s, pausa, continuação, troca de aviso, foco e Esc, com relógio simulado. Os testes atuais de aviso passam sem mudança.
4. **Botões e nota** na vaga aberta: rodapé do celular e painel do computador, na ordem do desenho. O lugar do "Me candidatei" só aparece na APAI-44.
5. **`simularVagas` passa a guardar as marcas,** como `simularPerfil`, com 200 ms de demora e opção de recusar.
6. **Telas no navegador,** nos três projetos: favoritar, dar nota, trocar e limpar; descartar e desfazer; falha em cada um; `dblclick` em Favoritar, em Descartar e no 8; Voltar depois de descartar; recarregar e ver as marcas; 360 px com o aviso sem cobrir botão; computador só com teclado.
7. Verificações do portal, cinco checks e cópia deste plano para `plans/APAI-42.md`.

## Testes atuais que mudam

Os da APAI-40 que dizem que a vaga aberta só tem "Candidatar", se existirem, ganham os botões novos. Nenhum teste sai nem afrouxa.

## Proibido

- Botão de favoritar ou descartar no cartão da lista.
- Mostrar "Me candidatei" sem função.
- Guardar marca no aparelho. Mexer na API.

## Out of scope

- "Você se candidatou?" e "Me candidatei": APAI-44. Arrastar: APAI-46.
- Lista de descartadas: a spec diz que não voltam.
- Levar os outros avisos para baixo.

## Risk

- **Limite conhecido:** descartar duas vagas em menos de 8 s deixa só a última com "Desfazer".
- **@PM e @Designer, para confirmar, nada trava:** o texto que ensina a limpar a nota (decisão 21) e os textos de falha.
- **@Reviewer:** última intenção, volta ao confirmado e totais sem conta duplicada.
- **@Tester:** rede lenta, trocar de ideia com o pedido no ar e "Desfazer" com o foco em cima por mais de 8 s.
- **@Security:** troca de conta com pedido no ar e com "Desfazer" na tela.
- **@Documenter:** `docs/DESIGN.md` (nota e aviso).
- **Desfazer:** reverter a PR. As marcas ficam no banco.
