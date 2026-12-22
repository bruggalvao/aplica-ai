# Plan APAI-9 — Preparar teste de telas (Playwright)

Spec: `specs/001-acesso-por-convite.md` · Branch: `chore/APAI-9-teste-de-telas`

## Goal
Um comando abre o portal num navegador de verdade e falha se a tela inicial não abrir, para as telas seguintes ganharem testes assim.

## Success criteria
- [ ] `npm run test:e2e` passa neste computador, sem Go, Docker nem API ligados.
- [ ] O mesmo comando falha se a tela inicial não abrir. Provado quebrando a tela de propósito, vendo o vermelho e desfazendo.
- [ ] `npm test` continua rodando só os testes de hoje, com a mesma quantidade.
- [ ] `lint`, `format:check`, `typecheck` e `build` passam e também conferem os arquivos novos.
- [ ] `README.md` diz como rodar. Linha para o `AGENTS.md` proposta no pull request.

Nenhum critério da spec é coberto aqui: esta tarefa prepara o caminho para o APAI-10 em diante.

## Files to read first
- `plans/APAI-1-tarefas.md` (T4) e `adrs/0008-testes-locais-depois-github.md`
- `frontend/package.json`, `vite.config.ts`, `tsconfig.json`, `.gitignore`, `.dockerignore`
- `frontend/src/telas/Entrar.tsx`, `src/App.tsx` e `src/testes/sessao.test.tsx` (como a sessão é simulada hoje)
- `biome.jsonc`

## Steps
1. **Instalar.** Em `frontend/`: `npm ci`, depois `@playwright/test` como dependência de desenvolvimento, em versão exata (1.66.1 em 2026-12-22). Só o Chromium: `npx playwright install chromium`.
2. **Teste primeiro**, em `frontend/e2e/inicio.e2e.ts`:
   - responde `GET /v1/account` com 401 dentro do próprio teste, no formato de erro da API, para simular alguém sem login;
   - abre `/` e espera o título "Entrar" visível;
   - falha se a página lançar qualquer erro de JavaScript.
   - Não conferir "Discord" nem "FastApply": os dois textos vão sair.
3. **Configurar**, em `frontend/playwright.config.ts`:
   - `testDir` em `e2e` e `testMatch` em `*.e2e.ts`. Com esse nome, o Vitest não pega o arquivo e a configuração dele não muda;
   - Playwright liga e desliga o Vite sozinho, em porta própria e fixa, sem reaproveitar um portal já aberto: assim não testa o servidor errado;
   - variável `E2E_URL` opcional: com ela, testa esse endereço e não liga o Vite. Serve para a futura publicação de teste;
   - sem repetição automática, para teste instável não passar escondido. Guardar rastro e imagem só quando falhar.
4. **Comando** `test:e2e` no `package.json`, separado do `npm test`.
5. **Conferência de tipos.** Incluir `e2e` e `playwright.config.ts` no `tsconfig.json`. Nos testes, importar `test` e `expect` de `@playwright/test`, porque os globais são do Vitest.
6. **Ignorar gerados.** `test-results/` e `playwright-report/` em `frontend/.gitignore` e `.dockerignore`. Conferir que o lint passa também depois de um teste que falhou.
7. **Provar que falha.** Quebrar a tela inicial de propósito, rodar, guardar a saída para o pull request e desfazer.
8. **Documentar.** `README.md`: instalar o navegador de teste e rodar. No pull request, propor ao PM esta linha para o `AGENTS.md`:
   `E2E` | `npm run test:e2e` (`frontend/`); outro endereço: `E2E_URL=<url> npm run test:e2e`

## Out of scope
- Testes de criar conta, entrar ou qualquer tela nova (APAI-10 em diante), e testes contra a API de verdade.
- Rodar no GitHub: os testes são locais por enquanto. Não mudar `.github/workflows/`.
- Outros navegadores, comparação de imagens, mudanças de tela ou de texto.
- Editar o `AGENTS.md`: quem inclui a linha é o PM.

## Risk
low: só ferramenta de desenvolvimento, nada vai para o app publicado.

- **Resposta simulada:** o teste prova que a tela abre, não que a API funciona. Os fluxos completos entram com as telas.
- **Navegador de teste:** na checagem de 2026-12-22, este computador já tinha o Chromium que a versão 1.66.1 pede. Outra versão pode baixar um novo.
