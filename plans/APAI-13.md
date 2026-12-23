# Plan APAI-13 — Tela Convidados

Spec: `specs/001-acesso-por-convite.md` (C1, C4, C5, C19) · Tarefas: `plans/APAI-1-tarefas.md` (T8) · Jira: [APAI-13](https://projectsbgg.atlassian.net/browse/APAI-13) · Branch: `feat/APAI-13-tela-convidados` · Base: `origin/main` em `c73bf57` · `risk:high`

## Goal

O dono gera, copia, troca e cancela convites pela tela Convidados. Um convidado não vê a tela em lugar nenhum e não a abre pelo endereço.

## Success criteria

- [ ] Gerar mostra o link uma vez, com "Copiar link". Sair da tela ou tocar em "Convidar outra pessoa" apaga o link da memória (C1).
- [ ] Gerar de novo para o mesmo e-mail troca o convite: a lista mostra um só e a tela mostra o link da última resposta (C4).
- [ ] Cancelar tira o convite da lista (C4).
- [ ] E-mail que já tem conta: "Este e-mail já tem conta. Nenhum convite foi gerado." como erro do campo, com o e-mail digitado mantido (C5).
- [ ] Convidado não vê "Convidados" na lateral, no Perfil nem na busca. Em `#convidados` ele cai em Hoje, sem piscar a tela e sem nenhum pedido a `/v1/guests` (C19).
- [ ] Toque duplo em "Gerar convite" ou "Cancelar convite" faz um pedido só.
- [ ] O fluxo inteiro passou com a API de verdade, descrito no PR (passo 8).
- [ ] Testes da API não procuram mais a porta 5432 por padrão, e o log do check `API` mostra que os testes de banco rodaram.

## Files to read first

- `docs/visuals/APAI-1/convidados*.html` (as quatro telas aprovadas) e `docs/DESIGN.md`.
- `frontend/src/App.tsx`, `estado/rota.ts`, `estado/acesso.ts`, `estado/sessao.ts`, `estado/envio.ts`.
- `frontend/src/componentes/Barra.tsx`, `Topo.tsx`, `resumo.ts`, `Busca.tsx`, `ui/Campo.tsx`, `ui/Botao.tsx`, `ui/Bloco.tsx`, `ui/Esqueleto.tsx`, `ui/Icone.tsx`, `ui/Avatar.tsx`; `telas/Perfil.tsx` (`ATALHOS`); `lib/datas.ts`, `lib/formato.ts`.
- `frontend/src/testes/acesso.test.tsx`, `barra.test.tsx`, `busca.test.tsx`, `sessao.test.tsx`; `frontend/e2e/api.ts`, `acesso.e2e.ts`.
- `backend/internal/auth/invite.go` e `plans/APAI-12.md`: o contrato, já na `main`.
- `backend/internal/database/databasetest/databasetest.go`, `.github/workflows/backend.yml`, `compose.yaml`, os dois `.env.example`.
- As skills `clean-code` e `clean-architecture`, como manda o `AGENTS.md`.

## Decisões

**1. Quem pode abrir.** A permissão vem de `conta.dono`, da sessão. A regra "esta tela é só do dono" fica em um lugar só, usado por `App`, `Barra`, `Busca` e `Perfil`. Em `App`, um convidado que pede `convidados` recebe `hoje` antes de a tela montar. Sem conta também não abre. Esconder é só conforto: quem protege é o 403 da API.

**2. Caminho no celular.** O desenho aprovado mostra quatro abas (Vagas, Candidaturas, Perfil, Convidados), mas o app de hoje tem cinco, e uma sexta não cabe com 44 px e texto legível em 360 px. Por enquanto, Convidados segue o padrão atual das telas sem aba: atalho no Perfil, só para o dono, e a aba Perfil marcada. Vira aba quando as telas da v1 trocarem as cinco abas. No computador, item na seção "Conta" da lateral, com o ícone do desenho.

**3. Onde ficam os dados.** O resumo do topo ("4 pessoas, 1 convite pendente") precisa da lista, então ela mora em uma loja pequena, `estado/convidados.ts`: a lista e a situação (`carregando`, `pronta`, `erro`).

- A loja entra em `esquecerDados()`. A resposta de um pedido antigo é descartada, como em `sessao.ts`, inclusive a que chega depois da troca de conta.
- **O link nunca entra na loja.** Ele fica só no estado do componente. Nada em `localStorage`, `console`, aviso flutuante ou endereço.
- Nada da lista é salvo no aparelho.

**4. Uma regra para atualizar.** Depois de gerar, cancelar, receber 404 ou ficar sem resposta: busca a lista de novo. A tela não adivinha o estado. Enquanto busca, a lista anterior continua visível; o esqueleto só aparece na primeira vez.

**5. Pedidos.** `enviar` de `acesso.ts` só faz `POST` e trata resposta sem corpo como falha. Generalize para `GET` e `DELETE`, aceitando 204. Evite import circular entre `sessao.ts`, a loja nova e quem faz os pedidos. As regras de hoje não mudam: prazo de 10 s e `POST` com 2xx sem corpo continua `sem-resposta`.

**6. `useEnvio` fica como está.** Ele é de formulário com senha. Não force a tela a caber nele.

## Comportamento

| Situação | O que a tela faz |
|---|---|
| Gerando | Botão travado na hora, inclusive para dois envios antes de redesenhar |
| 201 | Cartão "Convite pronto" no lugar do formulário, com foco no título. As listas continuam embaixo |
| 409 | O texto da API como erro do campo |
| 422 | A mensagem de `campos` no campo de e-mail |
| 401, em qualquer pedido | `carregar()` da sessão, que leva a Entrar |
| 403 e outros erros | Aviso com `textoDaRecusa`. Não recarregue a sessão sozinho no 403, para não criar um ciclo |
| Sem internet | Não envia, mantém o e-mail: "Sem internet. Nenhum convite foi gerado. Tente de novo quando a conexão voltar." Ao cancelar: "Sem internet. O convite não foi cancelado." |
| Gerar sem resposta | "Não deu para confirmar. Se o convite aparecer na lista, gere de novo para receber o link." Busca a lista. Nunca afirme que nada foi gerado |
| Cancelar: 204 | Busca a lista e avisa "Convite cancelado". Se o link na tela for desse convite, o cartão some. O foco vai para um título que continua na tela |
| Cancelar: 404 | Busca a lista e mostra o texto da API |
| Cancelar sem resposta | "Não deu para confirmar. Confira a lista." Busca a lista |
| Lista falhou | Aviso e "Tentar de novo" no lugar das listas. O formulário e o link continuam na tela |

- **Copiar:** o botão confirma com "Copiado", anunciado ao leitor de tela. `navigator.clipboard` pode não existir (HTTP fora de `localhost`) ou recusar: selecione o texto do campo e avise "Não deu para copiar. Selecione o link e copie."
- **Campo de e-mail:** `type="email"`, `autoComplete="off"` (é o e-mail de outra pessoa), `noValidate`. Quem valida é a API.
- **Data:** "Vale até amanhã, às 14h10", no fuso do aparelho.
- **Pessoas:** o dono é "Você, dono do app"; os outros, "Pode entrar". Nenhum botão nessas linhas. "Bloquear" e "Link de nova senha" do desenho não aparecem ainda.
- **Sem convites pendentes:** o cartão não aparece, como em `convidados-vazio`.
- **E-mail longo:** não estoura a linha em 360 px.
- Os textos dos cartões são os do desenho.

## Steps

Teste primeiro, veja falhar, depois implemente.

1. **Pedidos e loja.** Testes: 204 é sucesso; `POST` 2xx sem corpo segue `sem-resposta`; resposta velha não apaga a nova; trocar de conta zera a lista, e uma resposta atrasada não a devolve. Em `sessao.test.tsx` ou em um arquivo novo.
2. **Rota e entradas.** Testes: dono vê o item na lateral, no Perfil e na busca; convidado não vê em nenhum; convidado em `#convidados` vê Hoje e nenhum pedido sai; no celular, `convidados` marca a aba Perfil.
3. **Listas.** Esqueleto, listas, vazio, erro com nova tentativa e resumo do topo.
4. **Gerar.** Cada linha da tabela, o toque duplo (dois envios no mesmo instante), trocar o convite do mesmo e-mail, e o link fora da loja e do `localStorage`.
5. **Copiar e cancelar.** Área de transferência ausente e recusada; toque duplo; cancelar o convite cujo link está na tela.
6. **Telas do portal (Playwright, API simulada).** Um arquivo novo em `e2e/`: dono gera, copia, vê a lista e cancela; e-mail com conta; convidado no endereço direto. Em celular e computador, como os outros.
7. **Pendências da APAI-11, em commits separados.**
   - **Porta padrão do banco: 5433.** Mude juntos `databasetest.go`, `compose.yaml` (`BANCO_PORTA:-5433`), os dois `.env.example` e a porta do serviço em `backend.yml` (`5433:5432`). O nome do check continua `API`. Ajuste as linhas dos dois READMEs que mandam trocar 5432 por 5433 (`BANCO_PORTA`, `BANCO_URL`, `TESTE_BANCO_URL`). Mantenha o aviso de nunca rodar na 5432: um `.env` antigo ainda aponta para lá.
   - **`dono` nas respostas.** Teste o corpo de `POST /v1/accounts` e de `POST /v1/auth/login`: `true` para o dono, `false` para o convidado. Hoje só `GET /v1/account` é conferido. Se passar de primeira, está certo: o comportamento já existe.
   - Se este passo inchar o PR, tire a troca de porta, diga no PR e devolva como pendência. O teste de `dono` fica.
8. **Com a API de verdade.** Portal, API e banco só da tarefa, com outro nome de projeto do Compose e portas livres (sugestão: 5183, 8183 e 5443), na sua cópia do repositório. Confira a porta em `BANCO_URL` **antes** de subir a API. `PORTAL_URL` precisa ter a porta do portal da tarefa, senão a API recusa a origem e o link sai errado. Roteiro:
   1. Dono cria a conta pelo primeiro acesso e abre Convidados.
   2. Gera convite, copia o link e abre em outra sessão do navegador. A pessoa cria a conta e aparece em "Pessoas" quando o dono recarrega.
   3. Gera duas vezes para o mesmo e-mail: o primeiro link morre, o segundo funciona.
   4. Cancela um convite: o link morre.
   5. Tenta o e-mail de quem já tem conta: aviso no campo.
   6. Convidado em `#convidados`: vê Hoje, sem pedido a `/v1/guests`; chamando a rota à mão, recebe 403.
   7. Toque duplo: uma linha só em `invite`.

   Só e-mails `@exemplo.com`. No PR, conte cada passo e o resultado, sem colar link ou código. No fim, apague só o que você criou.
9. **Docs.** `backend/README.md`, "Convidar alguém": a tela já existe; o Swagger vira a alternativa. O guia de acesso em `docs/` é do Documenter, no mesmo PR: primeiro acesso, convidar, trocar, cancelar e entrar, dizendo que bloquear e nova senha ainda não existem.
10. Copie este plano para `plans/APAI-13.md` no PR.

## Out of scope

- Bloquear e desbloquear (APAI-14), link de nova senha (APAI-16), limite de tentativas (APAI-18).
- `limitAttempts`: opcional no card, fica para a APAI-18, que mexe nesse trecho.
- Trocar as cinco abas do app pelas da v1.
- Qualquer mudança no contrato das rotas de convite. Se faltar algo nele, pare e avise o Architect.
- Renomear FastApply no app, dependência nova, migração de banco.

## Risk

`risk:high`: acesso, link que cria conta e `.github/`.

- **Desfazer:** reverter o PR. Não há migração. Convites gerados continuam valendo até vencer.
- **@Security:** link só na memória do componente; e-mails dos convidados fora do aparelho e zerados na troca de conta; convidado sem pedido a `/v1/guests`; mudança de porta e de workflow.
- **@Tester:** toque duplo, resposta perdida ao gerar, resposta atrasada depois de trocar de conta, cancelar o convite do link aberto e área de transferência ausente. Confirme o roteiro do passo 8 por conta própria, no seu próprio banco.
- **@Reviewer e @Security:** abram o log do check `API` e confirmem que os testes de banco rodaram na porta nova.
- **@Designer:** a decisão 2 é um desvio consciente do desenho no celular. Avalie se o atalho no Perfil está claro. Confira 360 px, tema claro e escuro.
