# Plan APAI-35 — Candidaturas sem dados de exemplo

Spec: `specs/004-vagas-e-triagem.md` (V11; "em produção não há vaga de exemplo") · Tarefas: `plans/003-004-tarefas.md` · Jira: APAI-35 · Branch: `feat/APAI-35-candidaturas-vazia` · Base: `origin/main` depois da APAI-30 · Só portal

## Goal

Ninguém vê candidatura inventada. Até a tela nova chegar, Candidaturas mostra o estado vazio.

## Success criteria

- [ ] Candidaturas abre com "Nenhuma candidatura ainda." e "As vagas em que você se candidatar vão aparecer aqui.", nos dois temas e em qualquer largura.
- [ ] As 640 candidaturas e as entrevistas fictícias não existem mais no app, nem no arquivo publicado.
- [ ] Vagas, Perfil e Convidados continuam iguais.
- [ ] Tudo que saiu, inclusive testes, está listado no PR com o motivo.

## Files to read first

- `frontend/src/telas/Candidaturas.tsx`, `telas/Vagas.tsx` (modelo do vazio), `estado/loja.ts`, `estado/tela.ts`, `estado/sessao.ts`
- `frontend/src/componentes/`: `Quadro`, `Lista`, `DetalheCandidatura`, `Modais`, `Topo`, `resumo.ts`
- `frontend/src/dados/exemplo.ts`, `dominio/funil.ts`, `dominio/tipos.ts`
- `frontend/src/testes/` e `frontend/e2e/`

## Decisões

1. **Apagar em vez de esconder.** O desenho aprovado tem dois grupos, sem quadro de arrastar, filtros ou números. A APAI-43 faz a tela nova.
2. **Sai:** `dados/exemplo.ts`, `Quadro`, `Lista`, `DetalheCandidatura`, `Modais`, `estado/tela.ts`, e em `loja.ts` tudo que é de candidatura e entrevista.
3. **Fica:** `aviso` e `avisar` (com "Desfazer"), porque outras telas usam, e a parte do perfil, que é da APAI-37. O aviso "Dados de exemplo" continua no Perfil até a APAI-37.
4. **Antes de apagar um componente,** confira se só Candidaturas o usa. O que mais alguém usar, fica. Bibliotecas que sobrarem sem uso (`@dnd-kit/core`, `@tanstack/react-virtual`) saem do `package.json`.
5. A API não muda. `/v1/applications` e os testes dela ficam.

## Steps

Testes primeiro:

1. Candidaturas mostra o vazio, sem quadro, busca ou número, e sem "Dados de exemplo" no topo.
2. O arquivo publicado (`npm run build`) não contém uma empresa do exemplo.
3. e2e: a tela nos dois temas, em 360px, iPhone e computador, sem passar da borda.
4. Remover, ajustar os testes que passavam pelo quadro só para chegar a outra coisa, e rodar tudo.

**Testes que perdem o assunto** (conferir e listar no PR): em `telas.test.tsx`, "move de etapa e desfaz" e "a lista não desenha tudo de uma vez"; em `dominio.test.ts`, funil e dados de exemplo; em `telas-v1.test.tsx`, os casos de Candidaturas em "não promete" e "dado de exemplo"; em `campos.e2e.ts`, os filtros em 360px. Se o teste ainda protege algo que fica, ele muda de tela, não sai.

## Ordem

APAI-30 → **APAI-35** → APAI-37 e APAI-43. Pode andar ao lado da APAI-15.

## Out of scope

Tela com dados reais (APAI-43), currículo e perfil (APAI-37), API.

## Risk

low.
@Reviewer: cada teste removido precisa ter o motivo no PR.
@Tester: procurar no arquivo publicado qualquer nome fictício.
@Designer: conferir o texto do vazio.
Desfazer: reverter o PR.
