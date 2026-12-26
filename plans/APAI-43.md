# Plan APAI-43 — Tela Candidaturas

Spec: `specs/004-vagas-e-triagem.md` (V7 grupos, V8 "Sua nota", V10, V11) · Tarefas: `plans/003-004-tarefas.md` · Jira: [APAI-43](https://projectsbgg.atlassian.net/browse/APAI-43) · Branch: `feat/APAI-43-tela-candidaturas` · Base: `origin/main` depois da APAI-42 (escrito sobre `4348f7e`, com a APAI-41) · Só portal · Risco médio

Versão de 2026-12-25. **Vem depois da APAI-42** porque usa o aviso com "Desfazer" de 8 segundos, e da APAI-40, porque reaproveita a vaga aberta.

## Goal

A pessoa vê as candidaturas em dois grupos, marca quando uma vira entrevista e relê a vaga como ela era.

## Success criteria

- [ ] **V7:** dois grupos, "Me candidatei" e "Entrevista", cada um com seu número.
- [ ] **V7:** "Virou entrevista" muda o cartão de grupo, com "Desfazer" por 8 segundos.
- [ ] **V8:** o cartão com nota mostra "Sua nota 9".
- [ ] **V10:** abrir mostra a cópia guardada, com a descrição inteira, mesmo se a vaga mudou ou saiu do banco.
- [ ] **V11:** vazio, carregando, falha e sem internet.
- [ ] Link da vaga só com `http` ou `https`, em outra aba, com `rel="noopener noreferrer"`.
- [ ] **Nenhum caminho desta PR chama `DELETE /v1/jobs/{id}/application`.** Nada aqui apaga candidatura, anotação ou entrevista.
- [ ] Trocar de conta não deixa nada da anterior.
- [ ] 360 px, toque de 44 px, dois temas, teclado e leitor de tela.

## Files to read first

- `docs/DESIGN.md` (Candidaturas, Marcar), `docs/visuals/design-v1/candidaturas*`, `docs/visuals/favoritar-candidatar/vaga*`
- `backend/api/openapi.yaml`: `GET /v1/applications`, `GET /v1/applications/{id}`, `PATCH .../stage`, `DELETE .../stages/{em}`, `Candidatura`, `VagaDaCandidatura`
- `backend/README.md`, "Usar as candidaturas e as entrevistas"
- `frontend/src/telas/Candidaturas.tsx`, `componentes/resumo.ts`, `componentes/Topo.tsx`, `estado/acesso.ts` (`pedir`), `estado/rota.ts`, `estado/sessao.ts`, `lib/datas.ts`
- Da APAI-40 e da APAI-42: `lib/endereco.ts`, `lib/vaga.ts`, vaga aberta, `OpcaoSegmentada`, `Avisos`

## Decisões

### Dados

1. **Loja `estado/candidaturas.ts`,** no modelo das outras: dois grupos, `enviada` e `entrevista`, cada um com itens, total e situação. Pedido numerado, `esquecer()` em `esquecerDados()`, só em memória.
2. **Ao entrar na tela, os dois grupos são pedidos em paralelo,** com `limite=20`. Um que falha não esconde o outro.
3. **"Mostrar mais" sem pular ninguém.** A API pagina por número, e um cartão que muda de grupo desloca as páginas. Pedir sempre a página `floor(n / 20) + 1`, com `n` = quantas daquele grupo já estão na tela, e ignorar `id` repetido. Se não vier nenhuma nova e ainda faltar, pedir a página seguinte.
4. **`pedir` passa a aceitar `PATCH`.** O PATCH responde com corpo, então não entra na regra do 204.
5. **Ordem:** a da API, da enviada mais nova para a mais antiga, nos dois grupos.

### "Virou entrevista"

6. **`PATCH /stage` com `{ etapa: 'entrevista', atualizadaEm }`. O cartão só muda depois do 200,** porque "Desfazer" precisa do momento da etapa, que vem na resposta. Até lá, "Salvando..." no botão. Assim, em falha a tela já está no estado certo.
7. **Com o 200:** sai de um grupo, entra no outro na posição da data de envio, os dois números mudam e aparece "Virou entrevista" com "Desfazer". Se a posição cair além do que está carregado, muda só o número. O foco vai para o cartão seguinte ou para o título do grupo.
8. **Desfazer é `DELETE /stages/{em}`,** com o `em` da última etapa do `historico`. Só tira a etapa: anotações e entrevistas ficam. Se outra etapa entrou depois, a API recusa com 409.
9. **Respostas fora do comum:**

   | Resposta | O que fazer |
   |---|---|
   | 409 | reler a candidatura. Já está na etapa desejada: seguir como sucesso. Senão, atualizar o cartão e avisar "Esta candidatura mudou em outro lugar. Confira e tente de novo." |
   | sem resposta | reler. Mudou: sucesso. Não mudou ou não deu para ler: "Não deu para confirmar. Tente de novo." |
   | 404 | tirar da tela, "Esta candidatura não existe mais." |
   | sem internet | "Você está sem internet. Nada mudou.", sem pedido |

10. `useUmPorVez` no botão, contra o toque duplo.

### Abrir a vaga guardada

11. **Endereço `#candidaturas/<id da candidatura>`,** com a mesma regra da APAI-40: UUID, e o resto vira `#candidaturas`. Generalizar o que lê a vaga aberta em vez de copiar.
12. **A fonte é `GET /v1/applications/{id}`,** nunca `/v1/jobs/{id}`: a vaga pode ter mudado ou saído do banco, e a cópia não.
13. **Mesma apresentação da vaga aberta,** já aprovada, sem os botões de marcar. Separar da APAI-40 a parte que só desenha (título, fatos, descrição) e usar nas duas telas. No lugar de "Encontrada", "Candidatura" com "Hoje, no Gupy".
14. **Celular:** camada de tela cheia, como em Vagas. **Computador:** ocupa o lugar das duas colunas, com "Voltar para Candidaturas". Lista e rolagem se mantêm.
15. **Link: "Abrir vaga no site",** botão secundário, sempre por `enderecoSeguro(vaga.url)`. O banco não confere `application.job_url`, então a trava é do portal. Com `null`: "O link desta vaga não é válido."
16. **Descrição só como texto,** como na APAI-40.
17. **O cartão inteiro abre a vaga,** por um link só no título. Em Entrevista, "Ver vaga" é a parte visível desse mesmo link, sem segundo link para o leitor de tela. "Virou entrevista" fica por cima.
18. **Candidatura sem `vaga`** (criada à mão pela API): cartão sem link e sem "Ver vaga". O portal não cria nenhuma assim, mas a tela não pode quebrar.

### Tela

19. **Celular:** `OpcaoSegmentada` com "Me candidatei 5" e "Entrevista 2", e um grupo por vez. Abre em "Me candidatei". **Computador:** duas colunas. É a mesma marcação, só com CSS.
20. **Topo:** "7 em andamento", a soma dos dois, só quando ambos chegaram e a soma passa de zero.
21. **Cores que já existem:** `etapa-enviada` e `etapa-final` (o rosa do desenho), texto `#111111`, botão preto.

## Comportamento e textos

| Situação | O que aparece |
|---|---|
| Nenhuma nos dois grupos | exatamente a tela de hoje, sem filtro, número nem linha no topo |
| Me candidatei vazio | "Nenhuma esperando resposta." |
| Entrevista vazio | "Nenhuma entrevista ainda." e "Quando uma candidatura virar entrevista, marque no cartão dela." |
| Primeira carga | blocos no formato do cartão, com "Carregando candidaturas" para o leitor de tela |
| Falha | "Não consegui carregar suas candidaturas." e "Tentar de novo". Se só um grupo falhou, dentro dele |
| Sem internet | "Você está sem internet" e "Tentar de novo". Tenta sozinho no evento `online` |
| Data em Me candidatei | "Hoje", "Ontem", "Há 4 dias", pela data de envio |
| Data em Entrevista | "Desde hoje", "Desde ontem", "Há 3 dias", pela data da etapa |
| Nome acessível dos botões | "Virou entrevista: <cargo>, <empresa>" |
| Vaga guardada: carregando, falha e 404 | os da APAI-40, com "Esta candidatura não existe." e "Voltar para Candidaturas" |

Dias contados no fuso do aparelho, com `diasEntre`.

## Steps

1. **Funções puras, testes primeiro:** textos de data (virada da meia-noite), página a pedir depois de mudanças de grupo, posição pela data de envio.
2. **Loja, testes primeiro:** um grupo falha e o outro não, "Mostrar mais" depois de mover 1 e 20 cartões, resposta atrasada, troca de conta.
3. `PATCH` em `pedir`, com teste.
4. **`simularCandidaturas(page, ...)`** em `e2e/api.ts`, com estado, 200 ms de demora e recusas. Explícito em cada teste, sem resposta padrão.
5. **Tela:** grupos, cartões, estados e topo.
6. **"Virou entrevista" e "Desfazer",** com cada linha da decisão 9.
7. **Endereço e vaga guardada.** Separar a apresentação da APAI-40 sem mudar o visual dela: os testes de lá passam iguais.
8. **Telas no navegador,** nos três projetos: caminho completo, vaga com `id` nulo, `javascript:` no link, descrição com `<script>`, aba nova sem `opener` e sem `Referer`, `dblclick` em "Virou entrevista", Voltar, 360 px, dois temas e teclado.
9. Teste que falha se algum `DELETE` sair para `/application`. Verificações do portal, cinco checks e cópia deste plano para `plans/APAI-43.md`.

## Testes atuais que mudam

| Arquivo | Mudança permitida |
|---|---|
| `telas-v1`, `sessao`, `barra` e e2e que abrem Candidaturas (`telas`, `navegacao`, `topo`, `perfil`) | simular `/v1/applications` com os dois grupos vazios |

"Nenhuma candidatura ainda.", a falta de botão, filtro e número e a falta de linha no topo continuam iguais no vazio. Nenhum teste sai.

## Confirmação antes de corrigir (ponto da Security na APAI-41)

- **Nesta PR nada precisa de confirmação:** a única volta atrás é a da etapa, que não apaga anotação nem entrevista.
- **O botão que apaga entra na APAI-44, junto com a confirmação.** Nunca um sem o outro.
- **O que fica pronto para ela:** a tela guarda `historico`, `notas` e `vaga.id`.

## Out of scope

- "Me candidatei" e corrigir a marca, inclusive "Ainda não é entrevista" depois dos 8 s: APAI-44.
- Agenda, anotações, arquivar, busca e outras etapas: a API tem, a v1 não mostra.
- Dar nota aqui: a nota se muda na vaga.

## Risk

- **Até a APAI-44 entrar, "Virou entrevista" só se corrige em 8 segundos.** As duas devem sair na mesma publicação.
- **@PM e @Designer, para confirmar, nada trava:** os textos dos grupos vazios e a vaga guardada no computador ocupando o lugar das colunas, que o desenho não mostra.
- **@Security:** decisões 12, 15 e 16, e o teste do passo 9.
- **@Reviewer:** paginação depois de mover cartões e separação da vaga aberta sem mudar Vagas.
- **@Tester:** dois aparelhos mudando a mesma candidatura.
- **@Documenter:** `docs/DESIGN.md` (Candidaturas).
- **Desfazer:** reverter a PR. As etapas ficam no banco.
