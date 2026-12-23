# Plan APAI-25 — Testes automáticos no GitHub como trava da main

Jira: [APAI-25](https://projectsbgg.atlassian.net/browse/APAI-25) (critérios 1 a 6) · ADR: `adrs/0009-testes-no-github-como-trava.md` · Branch: `chore/APAI-25-ci-trava-main`, a partir de `origin/main` (3d99842), em worktree própria

## Goal
Nada entra na `main` sem as cinco verificações verdes no GitHub, e nenhum PR fica esperando uma verificação que não vai rodar.

## Success criteria
- [ ] **C1:** todo PR para a `main` mostra as cinco verificações com resultado, inclusive o que só muda documento.
- [ ] **C2:** `Telas do portal` roda `npm run test:e2e` com a API simulada.
- [ ] **C3:** cada verificação tem nome único.
- [ ] **C4 (depois do merge):** a `main` exige as cinco, vale para o dono da conta e não pede aprovação. Conferido no GitHub.
- [ ] **C5:** ADR 0009 no lugar do 0008; `AGENTS.md`, READMEs e modelo de PR sem a exceção.
- [ ] **C6:** nenhum teste apagado, pulado ou enfraquecido. Mesma quantidade de antes: 148 no portal, 14 de tela e 129 no robô (14 deles já pulados, por falta de dados pessoais).

## Files to read first
`.github/workflows/*.yml`, `frontend/playwright.config.ts`, `frontend/e2e/api.ts`, `AGENTS.md`, `README.md` (linha dos testes), `backend/README.md` (seção Verificações), `.github/pull_request_template.md`, ADRs 0008 e 0009.

## Quem faz o quê
| Parte | Quem | Quando |
|---|---|---|
| Steps 1 a 5 | Coder | Neste PR |
| Ligar a trava e conferir | Merger | Logo depois do merge |
| Tarefa em Feito e chamar o PM | Merger | Só depois da trava conferida |

## Steps (Coder, neste PR)

### 1. Rodar sempre
Nos quatro workflows, remova o `paths` de `push` e de `pull_request`. O resto do gatilho fica: `push` só na `main`, e `pull_request` para qualquer base. Não use `pull_request_target`, que daria permissões demais a PR de fora.

### 2. Nomes únicos
Dê `name` às tarefas (jobs). É esse o nome que a trava usa.

| Arquivo | Tarefa | Nome |
|---|---|---|
| `frontend.yml` | a que existe | `Portal` |
| `frontend.yml` | nova (passo 3) | `Telas do portal` |
| `backend.yml` | a que existe | `API` |
| `robo.yml` | a que existe | `Robô` |
| `repositorio.yml` | a que existe | `Repositório` |

### 3. Testes de tela
- Nova tarefa em `frontend.yml`, separada, para rodar ao mesmo tempo que `Portal`. Mesmo começo dela (checkout, Node 26 com cache, `npm ci`), depois `npx playwright install --with-deps chromium` e `npm run test:e2e`. Limite de 10 minutos.
- Se falhar, guarde `frontend/test-results/` com `actions/upload-artifact` (`if: failure()`, 7 dias), presa pelo SHA da versão, como as outras ações. O repositório é público: só pode haver dados de exemplo ali, como já é hoje.
- Em `playwright.config.ts`: `forbidOnly: !!process.env.CI`. Assim um `.only` esquecido falha no GitHub em vez de esconder os outros testes. O Vitest já faz isso.
- `retries` continua 0. Se um teste passar no PC e falhar no GitHub, ache a causa. Não aumente tempo nem repita às cegas. Duas tentativas sem sucesso: me chame.

### 4. Documentos
- **ADRs:** copie o 0009. No 0008, mude **só** a linha de status para `Superseded by [0009](0009-testes-no-github-como-trava.md)`.
- **`AGENTS.md`**, tabela Stack: `| Tests and publishing | GitHub Actions on every PR; publishing by hand | [0009](adrs/0009-testes-no-github-como-trava.md) |`
- **`AGENTS.md`**, troque a regra "Tests run locally for now…" por:
  > - GitHub Actions runs five checks on every PR and on `main`: `Portal`, `Telas do portal`, `API`, `Robô`, `Repositório`. `main` only accepts a PR with all five green and up to date, for the account owner too ([ADR 0009](adrs/0009-testes-no-github-como-trava.md)). Run the commands above for the folders you changed before opening the PR; the local result does not replace CI. Never add `paths` filters or skip conditions to these checks. Renaming one requires changing the branch protection in the same merge.
- **`AGENTS.md`**, troque a segunda frase da regra de publicação por: `Nothing deploys to production automatically; turning that on needs its own task.`
- **`README.md`**, linha "Testes": rodam no GitHub em todo PR e podem ser rodados no computador, com o link atual dos comandos.
- **`backend/README.md`**, última frase de Verificações: rodam em todo push na `main` e em todo PR.
- **Modelo de PR**, no Checklist: `- [ ] CI green on GitHub (all five checks); a local run does not replace it`
- Não mude `docs/PRD.md` (é do PM) nem `docs/discovery/` (é histórico).

### 5. Provar antes de pedir revisão
1. No PR da tarefa, as cinco verdes, com tempo de cada uma e contagem de testes no corpo do PR.
2. **PR de prova**, com base na branch da tarefa e não na `main`. Muda uma linha de um documento e nada mais: as cinco aparecem e passam. Num segundo commit, faça um teste de tela esperar um texto errado: `Telas do portal` fica vermelha, as outras quatro verdes, e o arquivo da falha é guardado.
3. Feche o PR de prova sem juntar, apague só essa branch e deixe o link no PR da tarefa.

Confira os workflows com o [actionlint](https://github.com/rhysd/actionlint) antes de enviar.

## Depois do merge (Merger)
O usuário pediu o CI em 22/12 ("bora implementar"), e a trava é o critério 4. Faça na ordem, sem deixar para depois:

1. **Espere as cinco verdes no commit novo da `main`.** Se uma falhar, não ligue a trava: chame o Coder.
2. **Guarde o estado atual** (`gh api repos/bruggalvao/aplica-ai/branches/main/protection`) em um comentário do PR.
3. **Ligue**, com o corpo em um arquivo UTF-8 (o nome `Robô` tem acento e se perde na linha de comando do Windows):
   `gh api -X PUT repos/bruggalvao/aplica-ai/branches/main/protection --input <arquivo>`

   ```json
   {
     "required_status_checks": {
       "strict": true,
       "checks": [
         { "context": "Portal", "app_id": 15368 },
         { "context": "Telas do portal", "app_id": 15368 },
         { "context": "API", "app_id": 15368 },
         { "context": "Robô", "app_id": 15368 },
         { "context": "Repositório", "app_id": 15368 }
       ]
     },
     "enforce_admins": true,
     "required_pull_request_reviews": {
       "required_approving_review_count": 0,
       "dismiss_stale_reviews": false,
       "require_code_owner_reviews": false,
       "require_last_push_approval": false
     },
     "restrictions": null,
     "allow_force_pushes": false,
     "allow_deletions": false
   }
   ```

   `15368` é o GitHub Actions: um resultado com o mesmo nome vindo de outro lugar não conta. O comando troca a proteção inteira, por isso o corpo repete o que já vale hoje. A documentação ainda lista `contexts`, em desuso, como obrigatório: se o GitHub recusar por isso, acrescente `"contexts": []` ao lado de `checks` e tente uma vez. Recusou de novo: pare e chame o Architect. O passo 4 confirma o que ficou valendo.
4. **Leia de novo e compare:** os cinco nomes iguais, letra por letra, aos que apareceram no commit da `main` (`commits/<sha>/check-runs`); `strict` e `enforce_admins` ligados; aprovações em 0; force-push e apagar desligados.
5. **Prove com um PR de documento** para a `main` (uma linha, branch `chore/APAI-25-prova`, sem ser rascunho). Leia `gh pr view --json mergeStateStatus,statusCheckRollup`: `BLOCKED` enquanto roda, `CLEAN` com as cinco verdes. **Não tente juntar nem enviar direto na `main` para testar:** se a trava falhar, entra de verdade. Feche sem juntar e apague só essa branch.
6. Comente o resultado no PR, mova o Jira para Feito e chame o PM.

### Como desfazer
Só com o OK do usuário, registrado no Jira. Estes dois comandos voltam ao estado de hoje, e continua sendo preciso abrir PR:
- `gh api -X DELETE repos/bruggalvao/aplica-ai/branches/main/protection/required_status_checks`
- `gh api -X DELETE repos/bruggalvao/aplica-ai/branches/main/protection/enforce_admins`

**Se os PRs ficarem presos esperando uma verificação que não aparece,** é nome diferente: corrija a lista pelo passo 3, sem desligar a trava. Reverter o PR desta tarefa com a trava ligada prende todos os PRs, porque os nomes antigos voltam: desfaça a trava antes.

## Out of scope
- Publicar, ligar publicação automática ou configurar Vercel e Render.
- Testes em iPhone e Android simulados (APAI-23): entram em `Telas do portal` sem mudar a trava.
- Cobertura mínima, lint do OpenAPI, busca de falhas de segurança nas dependências Node, trocar versões de ações.
- Os 14 testes do robô que dependem de dados pessoais: continuam pulados e contados, como diz o `AGENTS.md`.
- Mudar regras do ferramentalia.

## Risk
**high** (configuração de CI e proteção da `main`): use a etiqueta `risk:high`. Para `@Security`: nenhuma tarefa ganha segredo ou permissão além de `contents: read`, ações presas por SHA, nada de `pull_request_target`, e arquivo de falha sem dado real.

**Não testado neste plano:** os testes de tela em Linux (só rodaram no Windows até agora) e a troca da proteção. As respostas vêm do passo 5 e do passo do Merger.
