# Plan APAI-44 — "Candidatar" e "Me candidatei"

Spec: `specs/004-vagas-e-triagem.md` (V6, V7 marcar e corrigir) · Tarefas: `plans/003-004-tarefas.md` · Jira: [APAI-44](https://projectsbgg.atlassian.net/browse/APAI-44) · Branch: `feat/APAI-44-me-candidatei` · Base: `origin/main` depois da APAI-43 (escrito sobre `4348f7e`) · Só portal · **`risk:high`: tem botão que apaga dado sem volta**

Versão de 2026-12-25.

**Antes de codar** (está no card): o Designer desenha a candidatura aberta com os botões de corrigir e a confirmação, e o usuário aprova. Os passos 1 a 4 não dependem disso.

## Goal

A pessoa marca que se candidatou, pela pergunta ou pelo botão, e corrige um engano sem perder dado sem saber.

## Success criteria

- [ ] **V6:** "Candidatar" abre o site em outra aba e deixa "Você se candidatou?". "Sim" leva a vaga para Candidaturas. "Ainda não", Esc ou tocar fora não mudam nada.
- [ ] **V7:** "Me candidatei" na vaga aberta faz o mesmo, sem pergunta.
- [ ] **V7:** corrigir pela vaga aberta a devolve à lista, com favorita e nota.
- [ ] **Candidatura que já avançou só é apagada depois de uma confirmação que diz o que some.** Se não der para conferir, nada é apagado.
- [ ] Toque duplo e falha de rede não criam duas nem perdem a marca.
- [ ] Os números de Vagas, do menu e de Candidaturas acompanham.
- [ ] 360 px, toque de 44 px, dois temas, teclado e leitor de tela.

## Files to read first

- `docs/DESIGN.md` (Candidatar, Marcar, Pergunta), `docs/visuals/favoritar-candidatar/` (`se-candidatou*`, `vaga*`) e o desenho novo do Designer
- `backend/api/openapi.yaml`: `PUT` e `DELETE /v1/jobs/{id}/application`, `VagaAberta.candidatura`, `GET /v1/applications/{id}/interviews`
- `backend/internal/job/application.go`, para ver o que a correção apaga
- `telas/Convidados.tsx` (`LinhaDePessoa`: modelo de confirmação) e `componentes/fluid/morph-dialog/MorphDialog.tsx`
- Da APAI-40 à 43: `estado/vagas.ts`, `estado/marcas.ts`, `estado/candidaturas.ts`, vaga aberta, `Avisos`

## Decisões

### A pergunta

1. **Aparece no clique de "Candidatar",** no cartão e na vaga aberta, junto com a aba nova. Quem volta do site a encontra. Não é preciso detectar a volta.
2. **O link continua sendo o `<a>` da APAI-40.** O clique só anota qual vaga perguntar, sem `preventDefault` nem `window.open`. Link inválido não vira botão, então não pergunta.
3. **Fica só em memória.** Se o celular fechar o app enquanto a pessoa está no site, a pergunta se perde, e "Me candidatei" continua na vaga. Não guardar nada no aparelho.
4. **`MorphDialog`,** com o modelo de Convidados: painel embaixo no celular, janela no computador. O foco começa em "Ainda não", que não muda nada, e volta ao link ao fechar.
5. **O painel fica aberto enquanto salva** e só fecha com sucesso. Falha aparece dentro dele. Enquanto salva, Esc e tocar fora não fecham.

### Marcar

6. **`marcarCandidatura(id)` em `estado/marcas.ts`,** usada pelos dois botões, com `useUmPorVez`. É `PUT /v1/jobs/{id}/application`, sem corpo. Repetir é seguro.
7. **Sem resposta:** reler `GET /v1/jobs/{id}`. Com `candidatura`, é sucesso. Sem ela, ou sem leitura: "Não deu para confirmar. Tente de novo."
8. **Com sucesso, quem se move é a vaga, não a pessoa.** O cartão sai como ao descartar (`foraDaLista`, números e a decisão 10 ou 11 da APAI-42: lista no celular, próxima vaga no computador). Aparece "Vaga em Candidaturas" com "Desfazer". É o que diz o card, e não interrompe quem está triando.
9. **"Desfazer" chama a mesma correção abaixo,** com a mesma conferência. Não existe outro caminho para apagar.

### Corrigir

10. **Um lugar só: a candidatura aberta** (`#candidaturas/<id>`, da APAI-43). Dois botões secundários:

    | Etapa | Botões |
    |---|---|
    | `enviada` | "Não me candidatei" |
    | `entrevista` | "Ainda não é entrevista" e "Não me candidatei" |

11. **"Ainda não é entrevista"** é `DELETE /stages/{em}` da última etapa, como o "Desfazer" da APAI-43. Não apaga anotação nem entrevista, então não pergunta.
12. **"Não me candidatei"** é `DELETE /v1/jobs/{id}/application`, com o `vaga.id`. Uma função só, `corrigirMarca`, e sempre nesta ordem:
    1. reler `GET /v1/applications/{id}` e `GET /v1/applications/{id}/interviews`, em paralelo. Vindo do "Desfazer", o `id` da candidatura sai antes de `GET /v1/jobs/{id}`;
    2. calcular `oQueSePerde(candidatura, entrevistas)`;
    3. **lista vazia: apagar direto. Senão: confirmar antes;**
    4. **não deu para reler: não apagar,** e avisar "Não deu para conferir esta candidatura. Nada mudou."
13. **`oQueSePerde`, função pura.** Cada item entra se for verdade:

    | Condição | Texto |
    |---|---|
    | `historico` com mais de uma etapa, ou `etapa` diferente de `enviada` | "a marca de entrevista" (outra etapa: "as etapas marcadas") |
    | `notas` com algum texto | "suas anotações" |
    | uma ou mais entrevistas, **canceladas incluídas** | "1 entrevista marcada" ou "2 entrevistas marcadas" |

    A v1 não mostra anotações nem agenda, mas a API guarda. Conferir agora evita perder dado quando elas ganharem tela. A **nota de 1 a 10 não se perde**: fica na vaga.
14. **Confirmação:** o que vai sumir é o que acabou de ser lido, não o que estava na tela. Foco em "Cancelar"; o botão que apaga é o de perigo.
15. **Depois do 204:** volta à lista de Candidaturas, o cartão sai, a vaga sai de `foraDaLista` e os números de Vagas são pedidos de novo. Aviso "A vaga voltou para Vagas", sem "Desfazer": marcar de novo criaria outra candidatura, com outra data. Se a correção veio do "Desfazer" em Vagas, a pessoa continua lá, e o foco vai para o cartão.
16. **Sem resposta:** reler `GET /v1/jobs/{id}`. `candidatura` nula é sucesso. Senão, avisar e manter tudo.
17. **`vaga.id` nulo:** a vaga saiu do banco e a API não tem rota para corrigir. Sem o botão, com "A vaga original não existe mais, então não dá para corrigir a marca."

### Vaga que já tem candidatura

18. **Em `#vagas/<id>` com `candidatura`:** "Esta vaga está em Candidaturas." e o link "Ver em Candidaturas". "Candidatar" vira "Abrir vaga no site", sem pergunta. Sem "Me candidatei" nem "Descartar".

## Textos

| Situação | Texto |
|---|---|
| Pergunta | "Você se candidatou?" · "<Cargo>, em <Empresa>. A candidatura é feita no site da vaga." · "Sim, me candidatei" · "Ainda não" |
| Salvando | "Salvando..." |
| Falha ao marcar | "Não deu para salvar. Tente de novo." |
| Sem internet | "Você está sem internet. Nada mudou." |
| Confirmação | "Apagar esta candidatura?" · "Ela já avançou. Some para sempre: <lista>. A vaga volta para Vagas, com a favorita e a nota." · "Apagar candidatura" · "Cancelar" |
| Falha ao corrigir | "Não deu para corrigir. Tente de novo." |

O desenho escreve "na Ipê Dados". Usar "em", porque nem toda empresa pede "na".

## Steps

1. **Testes primeiro, sem tela:** `oQueSePerde` com cada condição sozinha, todas juntas, entrevista cancelada, anotação só com espaços (não conta) e etapa que voltou para `enviada` com histórico maior.
2. **`marcarCandidatura`:** sucesso, recusa, sem resposta com e sem marca, troca de conta no meio.
3. **`corrigirMarca`, o teste mais importante da PR:** para cada item da decisão 13, **nenhum `DELETE` sai antes da confirmação**. Uma das duas leituras falhou: nenhum `DELETE`. Cancelar: nenhum `DELETE`. Candidatura que avançou entre a tela e o clique: pergunta.
4. **Pergunta** nos dois lugares e "Me candidatei" na vaga aberta.
5. **Com o desenho aprovado:** botões de corrigir, confirmação e a decisão 18.
6. **Simulações com estado compartilhado** entre vagas e candidaturas em `e2e/api.ts`: marcar tira de uma e põe na outra.
7. **Telas no navegador,** nos três projetos: Candidatar com o site de destino simulado, voltar e responder; as duas respostas, Esc e fora; marcar e desfazer; marcar, virar entrevista, corrigir com confirmação; `dblclick` em "Sim" e em "Me candidatei"; "Me candidatei" pelo teclado; 360 px e dois temas.
8. Verificações do portal, cinco checks e cópia deste plano para `plans/APAI-44.md`.

## Testes atuais que mudam

- **APAI-43:** o teste "nenhum `DELETE` para `/application`" passa a dizer "nenhum `DELETE` sem confirmação quando a candidatura avançou". Fica mais exato, e a PR explica.
- **APAI-40 e 42:** os botões da vaga aberta ganham "Me candidatei", e clicar em "Candidatar" agora abre a pergunta. Nenhum teste sai.

## Proibido

- Chamar o `DELETE` fora de `corrigirMarca`.
- Apagar quando a conferência falhou, ou com base no que estava na tela.
- Dizer que o app enviou a candidatura. Mexer na API.

## Out of scope

- Arrastar: APAI-46.
- Corrigir candidatura cuja vaga saiu do banco: pede rota nova.
- Clique do meio do mouse em "Candidatar" abre o site sem perguntar.

## Risk

- **high: apaga sem volta.** Entre a conferência e o `DELETE` há um instante em que outro aparelho pode ter avançado a candidatura, porque a API não recebe a versão vista. Aceitável na v1: é a mesma pessoa em dois aparelhos ao mesmo tempo. Se @Security quiser fechar, é tarefa de API.
- **@PM, para confirmar, não trava os passos 1 a 4:** "Sim" move a vaga e a pessoa continua em Vagas (decisão 8). A spec também permite ler que a pessoa vai para Candidaturas.
- **@Designer, antes do passo 5:** candidatura aberta com os botões da decisão 10, a confirmação e a decisão 18.
- **@Security:** decisões 9, 12 e 13, e os testes do passo 3.
- **@Tester:** iPhone e Android de verdade, se houver, com o app instalado: abrir o site, voltar e ver a pergunta. O simulado não prova isso.
- **@Reviewer:** um caminho só para apagar.
- **@Documenter:** `docs/DESIGN.md` (corrigir marca e confirmação).
- **Desfazer:** reverter a PR. O que foi apagado antes não volta.
