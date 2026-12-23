# Plan APAI-23 — Testar as telas também em iPhone (WebKit) e Android

Spec: não há; vale o card e os 2 comentários · Jira: [APAI-23](https://projectsbgg.atlassian.net/browse/APAI-23) · Branch: `test/APAI-23-iphone-android` · Base: `origin/main` em `c73bf57` · `risk:high` (muda configuração de teste e `.github/`)

## Goal

`npm run test:e2e` roda todos os testes de tela em computador, iPhone (WebKit, o motor do Safari) e Android, no computador e no check "Telas do portal", com os 4 acertos de tela que sobraram da APAI-10.

## Success criteria

- [ ] Três perfis no Playwright: `computador`, `iphone` e `android`. Um comando roda os três (critérios 1 e 2 do card).
- [ ] Todo teste que existe hoje passa nos três perfis, sem `skip`, `fixme`, `retries` nem asserção retirada (critério 3).
- [ ] O log do check "Telas do portal" mostra testes dos três perfis, com total igual a 3 vezes o número de testes. O nome do check não muda.
- [ ] README diz como instalar os navegadores e que isto não substitui o teste em aparelho real (critérios 2 e 4).
- [ ] Em tela de celular, todos os campos do portal têm texto de 16px.
- [ ] Botão desativado é cinza, não amarelo apagado.
- [ ] Rótulo, dica e erro de campo têm 13px.
- [ ] `docs/DESIGN.md` não marca mais como "novo" o que já existe.

## Files to read first

- `frontend/playwright.config.ts`, `frontend/e2e/*.ts`, `.github/workflows/frontend.yml` (job `telas`).
- `frontend/src/componentes/ui/Botao.tsx`, `ui/Campo.tsx`, `ui/Seletor.tsx`, `componentes/Busca.tsx`; `telas/Candidaturas.tsx`, `telas/Mentor.tsx`, `telas/Perfil.tsx`; os `@utility texto-*` em `frontend/src/index.css`.
- `docs/DESIGN.md` (linhas 35 a 53) e `docs/visuals/APAI-1/estilo.css:13` (o botão desativado aprovado).
- `AGENTS.md` (tabela Commands), `README.md` ("Para quem mexe no código"), `adrs/0009-testes-no-github-como-trava.md`.
- Na branch da APAI-13 (PR #16): `frontend/e2e/convidados.e2e.ts`. As skills `clean-code` e `clean-architecture`, como manda o `AGENTS.md`.

## Decisões

| Ponto | Decisão | Por quê |
|---|---|---|
| Aparelhos | `devices['Desktop Chrome']`, `devices['iPhone 15']`, `devices['Pixel 7']` | Vêm prontos no Playwright, com motor, tamanho e toque certos |
| Bloco "no celular" | Fica como está e roda nos três perfis | Nenhum teste sai; são poucos segundos |
| Caminho que muda por aparelho | O teste olha a tela (menu lateral ou abas), como `portal()` já faz, e não o nome do perfil | O mesmo teste vale para os três |
| Repetição automática | Continua em `retries: 0` | Teste instável tem que aparecer |
| Workers | Padrão do Playwright | Só mudar com medição que justifique |
| Limite do job `telas` | 10 minutos | Hoje a etapa leva 15 s com 19 testes. Só aumentar se a medição passar de 5 minutos |
| Rótulos de 13px | Trocar o estilo só no `Campo` (`texto-legenda` e `texto-legenda-media` já existem) | Mudar `texto-detalhe` mexeria no portal inteiro |
| Editor `.tex` | 16px no celular e 13px de 1024px para cima | Código precisa de espaço no computador, e nenhum iPhone chega a essa largura, nem deitado |

## Steps

Teste primeiro em cada passo de tela: ver falhar, corrigir, ver passar.

1. **Preparar.** Worktree e branch a partir de `origin/main`. Em `frontend/`: `npm ci` e `PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium webkit` (a variável evita apagar navegadores de outros projetos). Nenhum banco, API ou Docker é necessário: a API é simulada.
2. **Porta.** A 4180 é fixa e a APAI-13 pode estar usando a mesma. Enquanto trabalha, ligue o seu Vite em `4190` (`npm run dev -- --port 4190 --strictPort`) e rode com `E2E_URL=http://localhost:4190`. Antes do PR, rode uma vez sem `E2E_URL`, com a 4180 livre. Não mude a porta do projeto. Se `convidados.e2e.ts` já estiver na main, o `LINK` dele cita 4180, mas é só texto de exemplo.
3. **Os três perfis** em `playwright.config.ts`. Rode tudo e anote o que falhou em cada um. Para cada falha, descubra de quem é a culpa:
   - **Do portal:** correção pequena entra aqui, com teste. Problema grande vai para o PM, sem esconder o teste.
   - **Do teste** (supõe menu lateral, por exemplo): ajuste o caminho, mantendo todas as asserções.
   - **Do simulador** (o WebKit do Playwright não faz algo que o Safari faz): adapte só esse ponto, com um comentário de uma linha dizendo o limite, e conte no PR.
   
   Pontos prováveis no WebKit: `setOffline` com `navigator.onLine`; duas abas (`BroadcastChannel`); o menu da conta (popover); foco em botão ao clicar, que o Safari não dá; `abort` nas rotas não simuladas.
4. **Prova de que a trava de API continua valendo** nos três perfis: tire uma simulação, de propósito e sem commitar, e veja o teste cair em cada um.
5. **Campos com 16px.** Novo teste dentro de "no celular", que passa por todos os campos de Mentor, Candidaturas (busca e os filtros Etapa e Plataforma, que pede a visão Lista) e Perfil (nome, cargo e `.tex`), mais a busca do topo.
   - Pergunta do Mentor, busca de candidaturas e `Seletor`: 16px em qualquer largura.
   - Busca do topo: hoje tem 16px só até 640px; com o iPhone deitado, volta a dar zoom. O estilo `texto-campo` só é usado ali: passe-o para 16px, tire o `max-sm:text-base` e use `texto-campo` nos campos acima onde o peso for o mesmo.
   - Editor `.tex`: mude o tamanho no contêiner, para os números das linhas continuarem alinhados com o texto.
   - Confira em 360px de largura que os dois filtros lado a lado não cortam o texto nem criam rolagem para o lado.
6. **Botão desativado.** Em `Botao.tsx`, troque `disabled:opacity-50` por fundo `superficie-elevada`, texto `texto-apagado` e cursor normal, sem o efeito de passar o mouse nem o de apertar. Teste de tela: "Tudo salvo" no Perfil com a cor calculada, nos temas claro e escuro.
7. **Rótulo, dica e erro com 13px** em `Campo.tsx`, com teste de tela em Entrar (rótulo) e em Criar conta com senha curta (erro).
8. **`docs/DESIGN.md`:** tire só a palavra "novo" de `texto-ciano`, `texto-erro` e `foco`. `texto-verde` continua "novo": ainda não existe no código. O card autoriza esta edição e o Designer a confere no gate.
9. **GitHub.** No job `telas`: `npx playwright install --with-deps chromium webkit` e o nome da etapa no plural. Nada mais muda: nem nome do job, nem permissões, nem versões das actions, nem gatilhos.
10. **Documentos.** `README.md`, em "Para quem mexe no código": o comando de instalação, o comando único, os três perfis e a frase de que o iPhone e o Android são simulados e não substituem o teste em aparelho real. `AGENTS.md`: linhas Install e E2E da tabela.
11. **Estabilidade.** Rode os três perfis 3 vezes seguidas. Se uma rodada falhar, ache a causa; não repita até passar.
12. **PR** com este plano, os números (testes por perfil, tempo da etapa antes e depois), o que falhou no passo 3 e como foi resolvido, e imagens do Perfil e de Candidaturas em iPhone, Android e computador.

## Junto com a APAI-13 (PR #16)

Quem juntar depois atualiza a partir da main (merge, sem force-push) e roda tudo de novo. Conflitos possíveis: `README.md`, `Busca.tsx`, `Perfil.tsx`, em linhas diferentes. Se Convidados já estiver na main, seus 5 testes também passam nos três perfis. Dois deles vão falhar por motivo conhecido:

- **"o dono gera, copia e cancela um convite"** procura o menu "Principal", que não existe no celular. Lá, o caminho é Perfil, Atalhos, Convidados: escolha pelo que está na tela.
- **`grantPermissions(['clipboard-read', 'clipboard-write'])`** dá erro no WebKit: conferi no Playwright 1.66.1 que ele só aceita `clipboard-read`. Peça `clipboard-write` só no Chromium. O teste tem que continuar provando que o link chegou à área de transferência. Se a leitura não funcionar no WebKit, cole o conteúdo em um campo.

Se a APAI-13 entrar depois, este ajuste é feito na branch dela. Avise no corpo do PR.

## Out of scope

- Aparelho real, publicação, versão de teste no ar e qualquer coisa no Neon.
- Trocar `texto-detalhe` fora do `Campo`; os botões que não usam `Botao` (enviar do Mentor, `BotaoSeta`, `CartaoGoogle`, `CartaoRobo`); a altura de 34px do botão pequeno.
- Firefox, comparação de imagens e novas dependências.
- Nomes dos cinco checks, proteção da main e os outros workflows.

## Risk

**high.** O risco é o check ficar verde sem testar o que promete.

- **@Reviewer e @Security:** abram o log do check e confirmem os três perfis e o total. Confiram que não há `skip`, `fixme`, `retries`, `continue-on-error`, `if:` novo nem asserção retirada, e que o workflow só mudou na instalação dos navegadores.
- **@Tester:** a prova do passo 4 nos três perfis e as 3 rodadas seguidas. Confira se cada teste adaptado ainda falha quando a função quebra.
- **@Designer:** botão cinza nos dois temas, campos de 16px, filtros em 360px, editor `.tex` no celular e no computador, rótulos de 13px e as três linhas do `DESIGN.md`.
- **@Documenter:** instalação e aviso de aparelho real no README; `AGENTS.md` igual ao que roda de fato.
- **Limite honesto:** o WebKit do Playwright usa o motor do Safari, mas não é o Safari do iPhone. O zoom ao tocar no campo, o teclado e a instalação na tela de início só se conferem em aparelho real.
- **Dados:** só endereços `@exemplo.com`. O repositório é público, e os arquivos de falha do check também.
