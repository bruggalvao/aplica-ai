# Plan APAI-37 — Tela Perfil

Spec: `specs/003-perfil-e-conta.md` (P1 a P9; instalar é da APAI-31, excluir é da APAI-39) · Tarefas: `plans/003-004-tarefas.md` · Jira: APAI-37 · Branch: `feat/APAI-37-tela-perfil` · Base: `origin/main` depois da APAI-35 e da APAI-36 · Só portal

## Goal

A pessoa diz o que procura e quando buscar, e encontra a conta dela no mesmo lugar.

## Success criteria

- [ ] **P1:** escolhe cargos da lista e escreve outro. **P2, P3, P4:** nível, modalidade, "Aceito vaga remota de outros países" e cidade.
- [ ] **P5:** salvar com algo faltando mostra o que falta em cada campo e leva o foco ao primeiro.
- [ ] **P6:** o que foi salvo aparece em outro aparelho.
- [ ] **P7:** dois horários, "A busca começa perto do horário escolhido." e "A busca ainda não está ligada. Seu horário fica guardado."
- [ ] **P8:** sem nome, currículo, CPF ou telefone. O perfil antigo do aparelho é apagado.
- [ ] **P9:** e-mail, Sair e Aparência com três opções, começando em "Igual ao aparelho".
- [ ] Sem internet, avisa e não diz que salvou. O que foi digitado continua na tela.

## Files to read first

- `frontend/src/telas/Perfil.tsx`, `estado/perfil-salvo.ts`, `estado/loja.ts`, `estado/sessao.ts`, `estado/aparencia.ts`, `estado/acesso.ts`, `estado/envio.ts`
- `frontend/src/estado/convidados.ts` (modelo de loja com servidor), `componentes/MenuConta.tsx`, `componentes/Topo.tsx`, `componentes/resumo.ts`
- `docs/visuals/design-v1/perfil.html`, `docs/DESIGN.md`, `backend/api/openapi.yaml`

## Decisões

1. **Três cartões, como no desenho:** "O que você procura", "Quando buscar vagas" e "Sua conta". Um botão só, "Salvar perfil", grava os dois primeiros.
2. **Cargos:** o cartão mostra os escolhidos. "+ Adicionar cargo" abre um painel com um campo e a lista por área. Digitar filtra pelos nomes parecidos: "Machine Learning Engineer" encontra ML Engineer. Sem resultado, aparece "Adicionar '<texto>'". **O desenho atual não mostra esse painel: o Designer desenha e o usuário aprova antes de programar.**
3. **Loja nova `estado/perfil.ts`,** no modelo de `convidados.ts`, com `esquecer()` chamado em `esquecerDados()`. Resposta de conta anterior é descartada.
4. **O rascunho fica na tela,** não no aparelho. Sair com mudança sem salvar não pergunta nada na v1.
5. **Cidade** aparece sempre; o rótulo diz "Cidade (só para híbrido ou presencial)" quando é opcional.
6. **Horários:** "Primeira" sempre tem valor; "Segunda" tem a opção "Nenhuma". São horas de Brasília, e a tela diz isso.
7. **Limpeza do aparelho:** ao abrir o app com sessão, apaga toda chave que comece com `aplicaai:perfil`. **Nunca ler nem apagar `fastapply:perfil`:** o FastApply pode usar o mesmo armazenamento. `perfil-salvo.ts`, `curriculo-exemplo.ts` e o aviso "Dados de exemplo" saem.
8. **`mudarTema` aceita `null`** ("Igual ao aparelho") e volta a seguir o aparelho na hora. O menu da conta continua trocando claro e escuro. A chave de aparência não muda.
9. **`usePessoa()`** passa a mostrar só o e-mail, sem o nome do perfil antigo.
10. **"Sua conta" é uma lista de linhas,** cada uma um componente, para a APAI-31 e a APAI-39 só acrescentarem a delas. Nenhum botão sem função entra agora.

## Comportamento

| Situação | A tela |
|---|---|
| Carregando | Blocos no formato dos cartões |
| Falha ao ler | Aviso e "Tentar de novo"; não mostra formulário vazio como se fosse o perfil |
| Nunca salvou | Formulário vazio, 08h e 18h |
| Salvou | "Perfil salvo" |
| 422 da API | Erro embaixo do campo certo |
| Sem internet ou erro do servidor | Aviso; o botão volta e nada se perde |
| 401 | Entrar, como nas outras telas |
| Toque duplo | Um pedido só; botão "Salvando" |

## Steps

Testes primeiro (Vitest e Testing Library), depois e2e com a API simulada:

1. Loja: ler, salvar, erro, resposta atrasada de outra conta, `esquecer()`.
2. Cargos: escolher, tirar, filtrar, escrever outro, repetido, limite de 10.
3. O que falta, foco no primeiro erro, cidade obrigatória ligando e desligando.
4. Limpeza: chaves do app somem, `fastapply:perfil` fica igual.
5. Aparência nos três valores, inclusive quando o aparelho muda de tema com o app aberto.
6. e2e nos três projetos: preencher e salvar pelo teclado e por toque; 360px sem passar da borda; dois temas; campos com 16px no celular.
7. Um teste à mão com a API de verdade e duas sessões da mesma conta (banco local de teste, porta 5433).

**Testes que perdem o assunto** (listar no PR com o motivo): em `telas.test.tsx`, currículo salvo e arquivo que não é `.tex`; em `telas-v1.test.tsx`, "dado de exemplo" do Perfil; em `campos.e2e.ts`, o editor com 13px. Os testes de `perfil-salvo` sobre uma conta não ver o perfil de outra **continuam**, agora sobre a loja nova.

Rodar: `npm ci`, `lint`, `format:check`, `typecheck`, `test`, `build`, `test:e2e`.

## Ordem

APAI-35 e APAI-36 → **APAI-37** → APAI-31 → APAI-39.

## Out of scope

Instalar (APAI-31), excluir conta (APAI-39), "Próxima busca" no menu (spec da busca).

## Risk

low. Apaga do aparelho o perfil antigo, como a spec manda.
@Designer: painel de cargos, "Segunda: Nenhuma" e o aviso de busca desligada.
@Tester: trocar de conta no mesmo navegador não mostra nada da anterior.
@Reviewer: `fastapply:perfil` intocada; testes removidos com motivo.
Desfazer: reverter o PR. O que foi apagado do aparelho não volta.
