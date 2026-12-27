# Plan APAI-48 — "Telas do portal" não cai mais por instalação lenta

Card: https://projectsbgg.atlassian.net/browse/APAI-48 · Branch: `fix/APAI-48-instalacao-das-telas`, a partir de `origin/main` (`496803c`) · Um PR · `risk:high`

## Goal
O check "Telas do portal" deixa de baixar pacotes do Linux a cada rodada, e uma preparação lenta não consome mais o tempo dos testes.

## Causa, vista nos logs
O lento é o `apt` (pacotes do Linux, parte `--with-deps`), não os navegadores. Mesmo commit, run `52033968379`:

| Parte da instalação | Tentativa 1 | Tentativa 2 |
|---|---|---|
| Listas do `apt` (6,9 MB) | 14 s | menos de 1 s |
| **191 pacotes do `apt` (140 MB)** | **10min17, a 227 kB/s** | **2 s, a 78,7 MB/s** |
| Navegadores (Chromium, WebKit e FFmpeg) | 12 s | cerca de 12 s |
| Passo inteiro | 11min07 | 38 s |

- **Não foi a primeira vez:** nas últimas 40 execuções do workflow, 3 das 38 instalações medidas foram lentas. As outras levaram de 28 a 55 s.
- **As outras duas também pararam no `apt`:** `51848557990` (tentativa 2) e `51908435427` (tentativa 1). Na primeira, só 28 dos 191 pacotes tinham descido em 8min30. Uma instalação assim pode passar de 20 min.
- **As três usaram o mesmo servidor**, `azure.archive.ubuntu.com`. Ele também serve rodadas rápidas, então o problema é intermitente.

## Success criteria
- [ ] Os 6 critérios do card, provados como na seção "Como provar".
- [ ] `docs/DESIGN.md` com as duas frases aprovadas.
- [ ] No diff final, só estes arquivos: `.github/workflows/frontend.yml`, `AGENTS.md`, `docs/DESIGN.md`, `plans/APAI-48.md`.

## Files to read first
`.github/workflows/frontend.yml`, `frontend/playwright.config.ts`, `adrs/0009-testes-no-github-como-trava.md`, `AGENTS.md` (regras do projeto), `docs/DESIGN.md` (linhas 80 e 81), [Docker](https://playwright.dev/docs/docker) e [CI](https://playwright.dev/docs/ci) na documentação do Playwright.

## Decisões
1. **Rodar o job `telas` dentro da imagem oficial do Playwright.** Ela já traz os pacotes do Linux e os navegadores, então o `apt` sai do caminho.
2. **Imagem `v1.66.1-resolute`, fixada pelo digest.** É a versão do `package.json` e o mesmo Ubuntu 26.04 que o check usa hoje.
3. **Manter `npx playwright install chromium webkit`, sem `--with-deps`.** Com a versão igual, não baixa nada. Se alguém trocar o Playwright, baixa os navegadores certos. Se falhar, o check fica vermelho.
4. **Limites separados:** 20 min só para os testes, o mesmo teto que hoje vale para o job inteiro, e 35 min para o job. Sobram 15 min para a preparação. O caso de 11min07 cabe: 11min07 + 20 = 31min07.
5. **Mesmo job, mesmo nome, sem `if` e sem `needs`.** A proteção da `main` não muda.
6. **Sem ADR novo:** o ADR 0009 continua valendo inteiro.

| Alternativa | Por que não |
|---|---|
| Guardar só os navegadores | Eles levam 12 s. Não ataca a causa, e o Playwright não recomenda |
| Guardar os pacotes do `apt` | Mais peças, e volta a ser lento quando a cópia vence ou a máquina muda |
| Só aumentar o limite | O pior caso pode passar de 20 min só na instalação |
| Instalar em outro job | Cada job é uma máquina nova: os pacotes não passam de um para o outro |

## Steps
1. **Workflow**, só no job `telas`. O job `verificar` (`Portal`) não muda.
   ```diff
      telas:
        name: Telas do portal
        runs-on: ubuntu-latest
   -    timeout-minutes: 20
   +    # Preparação até 15 min + testes até 20 min.
   +    timeout-minutes: 35
   +    # Já traz os pacotes do Linux: baixar pelo apt chegou a levar 10 min. Mesma versão do Playwright do package.json.
   +    container:
   +      image: mcr.microsoft.com/playwright:v1.66.1-resolute@sha256:07fc423d482c7c7f6d901f2f0ed3b1c8d091210f10d413a4ea03d8d3a24ec8d7
   +      options: --user 1001 --init --ipc=host
        defaults:
          run:
            working-directory: frontend
   ...
   -      - name: Instalar os navegadores
   -        run: npx playwright install --with-deps chromium webkit
   +      # A imagem já tem os navegadores. Só baixa se a versão do Playwright for outra.
   +      - name: Conferir os navegadores
   +        run: npx playwright install chromium webkit
          - name: Testar as telas
   +        timeout-minutes: 20
            run: npm run test:e2e
   ```
   - Confira o digest no registro antes de usar.
   - `--user 1001` vem do exemplo oficial; `--init` e `--ipc=host` são recomendações da documentação.
2. **`AGENTS.md`**, em "Project-specific rules", logo depois do item dos cinco checks:
   > - The `Telas do portal` job runs in the official Playwright image, pinned by tag and digest in `.github/workflows/frontend.yml`. When `@playwright/test` changes, update the image to the same version in the same PR. Dependabot is not expected to do it. Until then the job downloads the matching browsers, but the Linux packages stay from the old image.
3. **`docs/DESIGN.md`**, em "Patterns", sem mexer no texto que já existe:
   - **Fim da linha 80 (`- **Arrastar:**`)**, depois de "tocar em Favoritar na vaga aberta.":
     > Gesto rápido é a partir de 500 px/s, com pelo menos 40 px. A borda ignorada tem 24 px de cada lado. Na vaga que já é favorita, a faixa diz "Favorita". A última vaga da lista sai sem deslizar.
   - **Fim da linha 81 (`- **Tutorial de arrastar:**`)**, depois de "No computador não aparece.":
     > Com o celular deitado, os dois exemplos ficam lado a lado.
4. **Plano:** copie este arquivo para `plans/APAI-48.md` no PR.
5. **Provas no GitHub**, na ordem da próxima seção.
6. **PR:** selo `risk:high`, tabela de tempos antes e depois, e link de cada execução. Só então chame os revisores.

Não há teste automático novo: a mudança é na esteira, e as provas são execuções reais.

## Como provar
O PR fica em rascunho até o fim das provas. As provas P2 a P4 são commits temporários no próprio branch, cada um desfeito com `git revert`, sem force-push. Espere cada execução terminar antes de enviar o próximo commit, porque um envio novo cancela a anterior. O Merger junta com squash, para nada temporário entrar na `main`.

| Prova | O que fazer | Resultado esperado | Critérios |
|---|---|---|---|
| **P1. Normal** | Versão final, 3 execuções do job | Verde; 531 testes, 495 passaram, 36 pulados, 0 falhas; nenhum `apt-get` e nenhum `Downloading` no log | 1, 2, 6 |
| **P2. Lenta e com falha** | Passo temporário `sleep 667` antes de "Conferir os navegadores" e um arquivo `e2e/temporario.e2e.ts` com um teste que falha | Os 531 testes rodam até o fim, com 495 passando; só os 3 temporários falham (um por aparelho); check vermelho e "Guardar o que falhou" executado | 1, 3 |
| **P3. Instalação quebrada** | Trocar `webkit` por um nome que não existe | Check vermelho, testes não começam | 3 |
| **P4. Outra versão** | `@playwright/test` em `1.65.0` (com o lock), sem mudar a imagem | O log mostra o download do Chromium `1254` e do WebKit `2388`, e não os `1260` e `2413` da imagem | 4 |

- **P4** prova qual navegador é usado. Se algum teste falhar por diferença da versão antiga, anote e siga: essa versão não será entregue.
- **Critério 2, além do P1:** diff vazio em `frontend/` contra a `main`; `retries: 0` e os 3 aparelhos intactos.
- **Critério 3, além do P2 e P3:** leia a proteção da `main` antes e depois (só leitura): os mesmos cinco nomes, `strict` e `enforce_admins` ligados.
- **Critério 5:** `permissions: contents: read` e `persist-credentials: false` intactos; ações com o mesmo SHA; imagem com digest; nenhum segredo.
- **Critério 6, tempos:** job inteiro, "Initialize containers" (baixar a imagem, cerca de 1,1 GB), "Conferir os navegadores" e "Testar as telas". "Antes": 9min59 na rodada rápida e cancelado aos 20 min na lenta.
- **Depois das provas:** rode a versão final mais uma vez. Os 5 checks precisam estar verdes no commit que vai para revisão.

## Quando parar e devolver ao Architect
- Um teste que passa hoje falha só dentro da imagem. Não mude o teste nem o app.
- "Initialize containers" passa de 5 min em alguma rodada.
- `--user 1001` não consegue gravar em alguma pasta. Não troque para `root` por conta própria.
- "Testar as telas" passa de 15 min. Não aumente o limite: isso pede dividir os testes, em tarefa própria.

## Proibido
- Mudar, pular ou apagar teste; ligar `retries`; mexer em `frontend/` no diff final.
- Renomear o check, usar `continue-on-error`, filtro de pasta ou `if` no job.
- Mudar a proteção da `main`, desligar `enforce_admins`, force-push ou envio direto na `main`.
- Publicar, usar Neon, contas reais ou a porta 5432, abrir o Docker Desktop, tocar no FastApply, ou mudar a branch e os arquivos de `C:\personal-projects\aplica-ai`.

## Out of scope
Código do app, texto "Ainda não há vagas.", teste de girar o aparelho com o tutorial aberto, acelerar os testes, atualizar o Playwright, outros workflows.

## Risk
**high**, porque muda `.github/`. O app não muda.

- **Sobra um risco:** a imagem também é baixada da internet. Se a preparação passar de 15 min, o check ainda pode ser cancelado. Ele nunca fica verde por isso.
- **Reviewer e Security** conferem nos logs que os 531 testes rodaram, que só os 36 de sempre foram pulados e que o diff final não tem nada das provas.
- **Para desfazer:** reverter o PR. Não há dado nem configuração fora do repositório.
