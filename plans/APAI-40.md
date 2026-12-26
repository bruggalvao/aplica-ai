# Plan APAI-40 — Tela Vagas: lista, filtros e vaga aberta

Spec: `specs/004-vagas-e-triagem.md` (V1, V2, V11) · Tarefas: `plans/003-004-tarefas.md` · Jira: [APAI-40](https://projectsbgg.atlassian.net/browse/APAI-40) · Branch: `feat/APAI-40-tela-vagas` · Base: `origin/main` depois da APAI-39 e da APAI-47 (escrito sobre `1548b5f`) · Só portal · Risco médio

Versão de 2026-12-25.

## Goal

A pessoa vê as vagas dela em lista, filtra, abre a descrição inteira e vai ao site da vaga.

## Success criteria

- [ ] **V1:** filtros Novas, Todas, Favoritas e Com nota. O cartão mostra cargo, empresa, fonte, modalidade, cidade, nível e "Candidatar", e diz o que a fonte não informou.
- [ ] **V2:** tocar no cartão abre a descrição inteira. A partir de 1024 px, lista e vaga lado a lado; abaixo disso, a vaga ocupa a tela, com "Candidatar" fixo embaixo.
- [ ] Abrir tira a etiqueta "Nova" e baixa o contador. O cartão continua na lista, mesmo no filtro Novas, até recarregar.
- [ ] O menu mostra quantas vagas novas há, em qualquer tela.
- [ ] **V11:** sem vagas, carregando, falha e sem internet, cada um com sua tela.
- [ ] "Candidatar" abre em outra aba, só `http` ou `https`, com `rel="noopener noreferrer"`. Outro endereço não vira link.
- [ ] A descrição aparece como texto. Código dentro dela não roda.
- [ ] Voltar do celular fecha a vaga, e a lista está no mesmo ponto. Recarregar com a vaga aberta abre a mesma vaga.
- [ ] Trocar de conta não deixa nenhuma vaga da anterior na tela nem na memória.
- [ ] 360 px sem passar da borda, toque de 44 px, dois temas, teclado e leitor de tela.

## Files to read first

- `docs/DESIGN.md`, `docs/visuals/favoritar-candidatar/` (`vagas`, `vaga`, `favoritas-vazia`; valem sobre `design-v1`), `docs/visuals/design-v1/` (`estado-*`)
- `backend/api/openapi.yaml`: `/v1/jobs`, `/v1/jobs/{id}`, `/v1/jobs/{id}/seen`, `Vaga`, `VagaAberta`, `ListaVagas`
- `frontend/src/telas/Vagas.tsx`, `App.tsx`, `estado/rota.ts`, `estado/acesso.ts`, `estado/sessao.ts` (`esquecerDados`, `comAMesmaConta`), `estado/convidados.ts` (modelo da loja), `componentes/Barra.tsx`, `Topo.tsx`, `lib/datas.ts`, `lib/focar.ts`
- `frontend/src/componentes/ui/`: `OpcaoSegmentada`, `Chip`, `Bloco`, `Botao`, `LinkBotao`, `Avatar`, `Esqueleto`
- `frontend/e2e/api.ts`

## Decisões

### Dados

1. **Loja `estado/vagas.ts`,** no modelo de `convidados.ts`: pedido numerado, resposta antiga descartada e `esquecer()`, chamado em `esquecerDados()`. Só em memória, nada em `localStorage`.
2. **Filtro inicial: Todas,** como no desenho e na API. O filtro fica na memória, não no endereço.
3. **Lista de 20 em 20,** com botão "Mostrar mais" quando `tem_mais`. `depois` é o `id` do último item recebido. Ignorar `id` repetido. Trocar de filtro descarta o que ainda vai chegar. Falha em "Mostrar mais" mantém a lista e mostra o erro ao lado do botão.
4. **Números dos filtros:** a API dá só o `total` do filtro pedido. Ao entrar em Vagas, a lista vem do filtro atual e os outros três totais vêm com `limite=1`, em paralelo. Total que falhou: o filtro aparece sem número, sem aviso.
5. **Contador do menu:** o `total` de `novas`, guardado na mesma loja. É pedido uma vez, ao entrar no portal, em qualquer tela. Em Vagas, esse mesmo pedido serve ao filtro. Zero ou falha: não aparece.
6. **"Nova" sai depois do 204 de `PUT /seen`,** não antes. Um pedido por abertura, só se `nova` for verdadeira e só depois de a vaga carregar. Com sucesso: `nova` vira falso no cartão e na vaga, e o total de novas cai 1, nunca abaixo de zero. Se falhar, a etiqueta fica, sem aviso, e a próxima abertura tenta de novo.
7. **Resposta que chega depois de trocar de vaga ou de conta não muda a tela.** Usar `comAMesmaConta`, como nas outras telas. 401 segue o caminho que já existe.

### Endereço e navegação

8. **Vaga aberta é `#vagas/<id>`,** com `id` em formato UUID. `useRota` continua devolvendo `vagas`, e um `useVagaAberta()` devolve o `id`. Qualquer outra coisa depois da barra vira `#vagas`, como os endereços antigos.
9. **O cartão é um link de verdade** para `#vagas/<id>`, com a área toda clicável, como no desenho. "Candidatar" fica por cima, fora desse link.
10. **Voltar no celular:** se a vaga foi aberta pela lista, `history.back()`. Se entrou direto pelo endereço, troca por `#vagas` sem criar histórico.
11. **A lista não sai do lugar.** No celular, a vaga é uma camada fixa por cima, com rolagem própria. Lista, topo e abas ficam com `max-lg:invisible`: saem do teclado e do leitor de tela, e a rolagem se mantém. No computador, duas colunas com rolagem própria. É a mesma marcação nos dois casos, só com CSS. A animação de entrada usa `transform`, que pode prender a camada fixa: conferir no WebKit abrindo direto pelo endereço.
12. **Computador sem vaga aberta:** a coluna da direita diz "Escolha uma vaga para ler." Abrir a primeira sozinha tiraria a etiqueta "Nova" sem a pessoa ter lido.
13. **Foco:** ao abrir pela lista, vai para o título da vaga. Ao voltar, para o link do cartão. Trocar de filtro não tira o foco do filtro.

### Segurança

14. **`lib/endereco.ts` com `enderecoSeguro(url): string | null`:** usa `new URL(url)` sem base e só aceita `http:` e `https:`. Todo link de vaga passa por ela. Com `null`, no lugar do botão entra "O link desta vaga não é válido."
15. **O link é um `<a target="_blank" rel="noopener noreferrer">`,** não `window.open`. Sem busca prévia do site.
16. **Descrição e campos da fonte só como texto do React,** com `whitespace-pre-line` e quebra de palavra comprida. Proibido `dangerouslySetInnerHTML`, Markdown e transformar endereços em link.

### Telas

17. **Filtros com `OpcaoSegmentada`,** que já é um grupo de escolha única como no desenho. Ajustar para 44 px de altura, uma linha com rolagem lateral, setas do teclado e só a opção ativa no Tab. O componente hoje só aparece em teste, então nenhuma tela muda. Não usar `PillTabs`: aba pede um painel para cada uma.
18. **Um amarelo por tela:** o "Candidatar" da vaga aberta. Nos cartões, o botão é o secundário.
19. **Marcas que a API já devolve aparecem** ("Favorita", "Sua nota 8"). Os botões de favoritar, descartar e dar nota são da APAI-42.

## Comportamento

| Situação | O que aparece |
|---|---|
| Primeira carga | blocos no formato do cartão, com "Carregando vagas" para o leitor de tela |
| Recarga com lista na tela | a lista fica até a nova chegar |
| Falha na primeira carga | "Não consegui carregar suas vagas." e "Tentar de novo" |
| Sem internet (`navigator.onLine` falso) | "Você está sem internet", "Suas vagas aparecem quando a conexão voltar." e "Tentar de novo". Tenta sozinho no evento `online` |
| Todas vazia | "Ainda não há vagas." e "Rever meu perfil", como hoje, sem os filtros |
| Novas vazia | "Nenhuma vaga nova." e "Ver todas as vagas" |
| Favoritas vazia | "Nenhuma favorita ainda" e "Ver todas as vagas" |
| Com nota vazia | "Nenhuma vaga com nota ainda" e "Ver todas as vagas" |
| Vaga aberta carregando | título e empresa do cartão, se houver, e blocos no resto |
| Vaga aberta falhou | "Não consegui abrir esta vaga." e "Tentar de novo" |
| 404 | "Esta vaga não existe." e "Voltar para Vagas" |

"Nenhuma vaga ainda", horário de busca e "Como favoritar" estão no desenho, mas ficam fora: a busca e os botões ainda não existem.

## Textos do cartão e da vaga

| Campo | Regra |
|---|---|
| Empresa e fonte | "Ipê Dados, no Gupy" |
| Lugar | modalidade, depois a cidade: "Híbrido, São Paulo". Com `exterior`: "Remoto, exterior". Sem modalidade: "Modalidade não informada". Sem cidade: "Cidade não informada". Remoto sem cidade é só "Remoto" no cartão, como no desenho; na vaga aberta, "Remoto, cidade não informada" |
| Nível | "Júnior", "Pleno", "Sênior" ou "Nível não informado" |
| Salário, na vaga aberta | como a fonte escreveu, ou "Não informado" |
| Encontrada, na vaga aberta | "Hoje, no Gupy", "Ontem, no Gupy" ou a data, no fuso do aparelho |
| Sobre a vaga | descrição inteira, ou "A fonte não informou a descrição." |
| Botão | "Candidatar", com nome acessível "Candidatar: <cargo>, abre o site da vaga" |
| Contador do menu | "6", com " novas" para o leitor de tela ("nova" quando for 1) |

- O desenho da vaga aberta mostra "Remoto, Brasil". Não escrever "Brasil": a API não diz o país.
- "1 de 6 novas", do desenho do celular, fica fora: o número muda assim que a vaga abre.

## Steps

1. **Funções puras, testes primeiro:** `lib/endereco.ts` (aceita `http` e `https`; recusa `javascript:`, `data:`, `file:`, relativo, `//site`, vazio e com espaço ou maiúscula disfarçando o esquema) e `lib/vaga.ts` (textos da tabela).
2. **Endereço:** `useVagaAberta` em `rota.ts`. Testar endereço direto, inválido, Voltar e recarregar.
3. **Loja, testes primeiro:** páginas sem repetir, troca de filtro no meio, `seen` uma vez, falha no `seen`, contador, resposta atrasada e troca de conta no meio.
4. **`simularVagas(page, ...)` em `e2e/api.ts`** e o equivalente nos testes de tela. Chamar de forma explícita em quem entra no portal: agora toda tela pede o total de novas. **Não pôr resposta padrão na trava "pedido não simulado".**
5. **Lista:** `telas/vagas/` com cartão, filtros, "Mostrar mais" e estados. `telas/Vagas.tsx` só monta.
6. **Vaga aberta:** duas colunas e camada do celular.
7. **Menu:** contador na lateral e nas abas, com as cores do desenho.
8. **Telas no navegador,** nos três projetos: caminho completo, celular com Voltar e rolagem, 360 px, dois temas, teclado, descrição com `<script>` e `<img onerror>`, palavra de 300 letras, link inválido e aba nova sem `opener` e sem `Referer`, com o site de destino simulado.
9. Verificações do portal e cópia deste plano para `plans/APAI-40.md`.

**Ordem de commits:** 1 a 3, 4, 5, 6, 7 e 8. Uma PR só. Se passar muito de 1.000 linhas fora os testes, avisar o PM antes de abrir: o corte natural é o contador do menu.

## Testes atuais que mudam

| Arquivo | Mudança permitida |
|---|---|
| `src/testes/telas-v1`, `barra`, `sessao`, `acesso`, `convidados`, `perfil` | simular `/v1/jobs` |
| `telas-v1`: "o convidado em #convidados cai em Vagas, sem pedir a lista" | a lista exata de pedidos ganha os de `/v1/jobs` e continua exata, sem `/v1/guests` |
| `e2e/telas`, `acesso`, `convidados`, `perfil`, `navegacao`, `topo` | chamar `simularVagas` onde alguém entra no portal |

"Ainda não há vagas.", "Rever meu perfil", a falta de linha de resumo e a lista de promessas proibidas continuam iguais. Nenhum teste sai.

## Proibido

- Botão sem função, dado inventado ou vaga de exemplo no portal.
- Guardar vaga no aparelho ou pôr mais que o `id` no endereço.
- Mexer na API. Se faltar algo nela, devolver ao PM.

## Out of scope

- Favoritar, descartar, "Desfazer" e nota: APAI-42.
- "Você se candidatou?" e "Me candidatei": APAI-44.
- Arrastar e tutorial: APAI-46.
- Campo de busca: fora da v1, decisão do usuário.
- Horário de próxima busca: a busca ainda não existe.

## Risk

- **Em produção a tela abre vazia** até a busca existir. A conferência com vagas depende dos testes.
- **@PM e @Designer, escolhas minhas para confirmar. Nenhuma trava o começo:**
  1. computador sem vaga aberta mostra "Escolha uma vaga para ler.", sem abrir a primeira;
  2. textos novos de Novas vazia, Com nota vazia, falha, link inválido e sem descrição, que o desenho não traz;
  3. "1 de 6 novas" fica fora.
- **@Security:** decisões 14 a 16 e troca de conta com pedido no ar.
- **@Reviewer:** nenhuma simulação padrão escondendo pedido, e `esquecer()` cobrindo lista, vaga aberta e contador.
- **@Tester:** celular com Voltar do sistema, rolagem mantida, vaga aberta por endereço direto e teclado nas duas colunas.
- **@Documenter:** `docs/DESIGN.md` (filtros, vaga aberta, contador).
- **Desfazer:** reverter a PR. Sem banco, sem API.
