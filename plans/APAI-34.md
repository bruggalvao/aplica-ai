# Plan APAI-34 — Trocar a logo pelo robozinho ciano
Spec: nenhuma · Card: APAI-34 (decisões no comentário) · Branch: `feat/APAI-34-logo-robozinho` · Base: `origin/main` em `d1654f3`

## Goal
O bumerangue some do portal, dos ícones e dos arquivos de design. No lugar entra o robozinho do kit, sem redesenho. Ele se anima uma vez quando o app abre ou recarrega e depois fica parado. Um PR só, sem mexer na API nem no robô de busca.

Kit: `C:\Users\Bruno\OpenBot\Shared\aplica-ai\kit-logo\conteudo\robozinho-ciano\`. Usar `robozinho-icone.svg` e `robozinho-animado.svg`. `pagina-de-teste.html` e `outros-olhos/` não entram no repositório.

## Success criteria
1. Nenhuma logo antiga nas telas, na tela sem internet, na aba do navegador, no manifesto e nos ícones de iPhone e Android.
2. `design/marca/` e `design/fastapply.figcraft` usam a logo nova.
3. A animação toca ao abrir e ao recarregar. Não toca de novo ao trocar de tela, sair ou entrar na conta sem recarregar.
4. Com "reduzir movimento", a logo fica sempre parada.
5. Nenhuma cor visível do app muda fora da logo.
6. `docs/DESIGN.md` com os quatro ajustes aprovados.

## Decisões
1. **Quando anima.** O usuário escreveu em 26/12: "34. sim para tudo (só na entrada e no refresh)". Vale a leitura do PM: uma vez por carregamento da página, em qualquer tela em que o app abrir.
2. **Logo como `<img>`, não como SVG dentro do React.** O desenho usa `id` nos degradês, e o menu lateral e o topo existem juntos na página: os `id` repetidos se misturariam. A parada vai dentro do código, por `import logo from './logo.svg?inline'`, para não depender da internet. A animada fica no endereço fixo `/assets/logo-animada.svg`: se faltar, a parada aparece. **Ajuste de 27/12:** a primeira versão deste plano usava endereço também na parada. O Coder mediu, no site montado, a logo do recado sumindo no WebKit (o motor do Safari) sem internet e com o service worker ativo.
3. **Mudança permitida no kit:** só o `aria-label`, que vira `AplicaAi`. Nada de traço, cor ou tempo. No `logo-animada.svg`, vale também um comentário `biome-ignore` ao lado do `!important`, que o lint barra.
4. **Cores do tema do navegador e do manifesto não mudam** (`#00a9d5` e `#f3f3f0`).
5. **O token `ciano-vivo` sai do CSS**, porque só pintava o bloco antigo e fica sem uso. A cor continua dentro do desenho e na tabela do guia. Nada visível muda.

## Onde a logo antiga aparece
| Lugar | O que fazer |
|---|---|
| `frontend/src/componentes/Marca.tsx` | Apagar `Bumerangue`; `Marca` passa a usar `<img>`, com o novo `componentes/logo.svg` |
| `Acesso.tsx:19`, `Barra.tsx:63`, `Topo.tsx:25` (em `componentes/`) | `<Marca animada />` |
| `componentes/PassosParaInstalar.tsx:25`, `telas/Candidaturas.tsx:35`, `telas/vagas/Lista.tsx:31` | Nada: `<Marca />` parada, já troca sozinha |
| `frontend/src/index.css:53` e `:121` | Tirar `ciano-vivo` |
| `frontend/public/sem-internet.html:36` | Desenho novo dentro da página |
| `frontend/public/assets/`: `logo.svg`, `favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | Trocar, com os mesmos nomes e tamanhos |
| `design/marca/`: `boomerang.svg`, `icone-app.svg`, `icone-iphone.svg`, `icone-maskable.svg` | Ver passo 1 |
| `design/fastapply.figcraft` | Ver passo 6 |
| `docs/DESIGN.md:8` e `:28`; `docs/app-instalavel.md`, "Trocar o ícone" | Ver passo 7 |
| `frontend/src/testes/icones.test.ts:11` | Ver Testes |

`index.html` e `site.webmanifest` não mudam: os nomes dos arquivos são os mesmos. `ia.svg` e `ia-esquerda.svg` não são a logo. `docs/visuals/` e `plans/` são histórico e ficam como estão.

## Files to read first
`docs/DESIGN.md`, `docs/app-instalavel.md`, `frontend/src/componentes/Marca.tsx`, `frontend/src/App.tsx`, `frontend/src/telas/Convite.tsx`, `frontend/public/sem-internet.html`, `frontend/public/sw.js`, `frontend/src/testes/icones.test.ts`, `frontend/src/testes/service-worker.test.ts`, `frontend/e2e/app-instalado.e2e.ts`, `frontend/e2e/topo.e2e.ts`.

## Steps
1. **Fontes em `design/marca/`.** Apagar `boomerang.svg` e `icone-app.svg`. Criar:
   - `logo.svg`: o `robozinho-icone.svg`;
   - `logo-animada.svg`: o `robozinho-animado.svg`;
   - `icone-iphone.svg`: o `logo.svg` sem o `rx="296"` do fundo, ou seja, quadrado cheio;
   - `icone-maskable.svg`: igual ao do iPhone, com o desenho a 90%. No grupo principal, trocar `scale(2.2)` por `scale(1.98)`. O fundo continua inteiro.
2. **Imagens em `frontend/public/assets/`.** `logo.svg` e `logo-animada.svg` são cópias idênticas das fontes. O `logo.svg` daqui é o ícone da aba; uma segunda cópia idêntica fica em `frontend/src/componentes/logo.svg`, para a `Marca`. As outras saem assim:

   | Arquivo | Fonte | Tamanho | Fundo |
   |---|---|---|---|
   | `favicon.ico` | `logo.svg` | 16, 32 e 48 no mesmo arquivo | canto transparente |
   | `icon-192.png`, `icon-512.png` (`any`) | `logo.svg` | 192 e 512 | canto transparente |
   | `apple-touch-icon.png` | `icone-iphone.svg` | 180 | opaco, RGB sem transparência |
   | `icon-maskable-512.png` | `icone-maskable.svg` | 512 | opaco, RGB sem transparência |

   - Desenhar cada tamanho direto do SVG, sem reduzir uma imagem grande. O Chromium do Playwright, que o projeto já tem, faz isso. Nenhuma dependência nova; o script não entra no repositório, e o PR conta como as imagens foram feitas.
   - **Margem do Android:** ele garante só um círculo de raio 40%, ou 410 px em 1024. A bolinha da antena chega a 439 px do centro; a 90%, chega a 395 e cabe. O brilho fraco em volta dela pode ser cortado.
3. **`Marca`.** Um `span` de 44 (`size-11 shrink-0`), com `aria-hidden` e aceitando `className`. Dentro, a logo parada: `import logo from './logo.svg?inline'` e `<img src={logo} alt="">`. O desenho, de 2 kB, vai dentro do código e aparece mesmo sem internet. Não importar de `public/` nem guardar a logo no service worker, que só guarda a página sem internet. O bloco preto e os cantos já vêm no desenho.
   - Com `animada`, uma segunda imagem fica **por cima** da parada, em um bloco `#111` com o mesmo canto (296/1024 do lado). O `logo-animada.svg` não tem o bloco preto. Encaixe inicial: largura 81%, 7% da esquerda, 4% do topo. O Designer confere, para não haver salto na troca.
   - A de cima some **2,4 s depois de carregar**. O kit repete a cada 6 s, e nesse ponto a pose é a mesma da logo parada. Se ela não carregar, some na hora.
   - Com "reduzir movimento", esconder a de cima com `motion-reduce:hidden`. A regra que vem dentro do arquivo do kit não funciona em `<img>`.
   - Cada montagem usa um número novo no endereço (`/assets/logo-animada.svg?2`). Sem isso, o Safari começa a segunda no meio do movimento.
4. **Uma vez por carregamento.** Uma variável no módulo diz se a animação já **terminou**. Nada em `localStorage`.
   - Ler o valor no começo do `useState`. Marcar como terminada só no fim dos 2,4 s, ou no erro de carga. Cancelar o relógio ao desmontar.
   - **Não marcar quando ela começa.** Quem já está na conta vê primeiro `Entrar` com "Carregando...", e só depois o portal. Marcando no começo, a animação seria cortada ali e o portal abriria parado. O mesmo vale para `Convite`. Quem monta antes do fim começa a animação de novo.
   - O menu lateral e o topo montam juntos: os dois animam e param por conta própria.
5. **Tela sem internet.** Trocar o `span` do bumerangue pelo conteúdo do `logo.svg` dentro da página, com `aria-hidden="true"` e sem `xmlns`, `role`, `aria-label`, `width` e `height`. Tirar a regra `span` do CSS e deixar o `svg` com 44 de lado. Parada, sem animação. Por último, trocar o nome do cache em `sw.js` pelo valor que o teste mostra.
6. **`design/fastapply.figcraft`, feito pelo Designer e entregue ao Coder antes do PR.** Partir do arquivo de `d1654f3`.
   - Trocar o desenho nos componentes `Marca · bumerangue` (as 31 cópias acompanham) e nas artes soltas; renomear para `Marca · robozinho`.
   - Atualizar os textos e descrições que falam do bumerangue, os quadros "Animação do bumerangue" e a miniatura.
   - O `Carregador` com bumerangue girando sai se nenhuma tela o usar; o app já mostra blocos ao carregar.
   - No fim, nenhum "bumerangue" em `document.json`, sem diferenciar maiúsculas. Não renomear o arquivo nem mexer no nome FastApply: isso é da APAI-33.
7. **Textos.** Em `docs/DESIGN.md`:
   - linha 8: "A identidade atual fica: robozinho ciano no bloco preto, Outfit e Geist, blocos de cor sem borda e sem degradê. O degradê só existe dentro do desenho da logo.";
   - linha 28, uso do `ciano-vivo`: "Só dentro do desenho da logo";
   - em "Patterns", linha nova: "**Logo:** anima uma vez quando o app abre ou recarrega e depois fica parada. Trocar de tela não repete. Com "reduzir movimento", fica sempre parada.";
   - em "Sem internet", acrescentar: "Usa a fonte do sistema, porque só esse arquivo fica guardado no aparelho.";
   - em "Instalar", acrescentar: "O passo a passo do iPhone abre em painel, e o botão no Perfil é cinza.";
   - em "Ajustes no código atual", tirar quatro linhas: ícones com cantos transparentes, service worker, fontes do Google e fundo do manifest. **Não existe linha própria da logo nessa tabela.** Ficam três: contraste, textos de 10 e 11px e corte de 6.000 caracteres.

   Em `docs/app-instalavel.md`, tirar "A APAI-34 deve entrar nesta fase.".
8. Copiar este plano para `plans/APAI-34.md` no PR.

## Service worker e cache
- `sem-internet.html` muda, então o nome do cache muda. O `sw.js` novo guarda a página nova e apaga o cache antigo ao ser ativado.
- O service worker **não guarda ícones nem a logo**, então não os deixa velhos.
- O navegador pode mostrar o ícone antigo da aba por um tempo. Isso não é defeito.
- Quem já instalou o app pode ficar com o ícone antigo. Como nada foi publicado, manter os nomes é seguro **se este PR entrar antes da primeira publicação**. Depois dela, valem as regras de `docs/app-instalavel.md`.

## Claro e escuro
O arquivo é o mesmo nos dois temas. No claro, o bloco preto aparece inteiro. No escuro, o fundo do topo e da entrada também é `#111111`: o bloco some, e o robozinho fica solto, bem visível. No menu e nos cartões escuros, a borda quase não aparece. É o esperado: não criar contorno nem versão clara.

## Testes
**Mudam:**
- `icones.test.ts`, "o logo é o bumerangue no ciano da paleta": passa a conferir o robozinho. As duas cópias do `logo.svg` (`public/assets/` e `src/componentes/`) e o `logo-animada.svg` são idênticos às fontes em `design/marca/`; o `logo.svg` tem `ic-metal`, `ic-luz`, `ic-halo` e `ic-reflexo`; os dois têm `aria-label="AplicaAi"`.
- `service-worker.test.ts`, "a página sem internet não busca nada fora dela": o desenho usa `url(#ic-metal)`, que aponta para dentro da própria página. Trocar só `url\(` por `url\((?!#)`. Provar no mesmo teste que `url(/x.png)`, `url("/x.png")` e `url(https://x)` continuam barrados.

**Novos, rápidos (Vitest):**
- **A antiga não volta:** nenhum `bumerangue`, `boomerang` ou `0.32 34.92` (início do traço antigo) em `frontend/src` (fora `testes/`), `frontend/public`, `design/marca` e `docs/DESIGN.md`, nem em nome de arquivo.
- **Tela sem internet:** tem os quatro `id` do desenho novo e nenhum repetido.
- **`Marca`:** sem `animada`, só a parada; com ela, a de cima some aos 2,4 s; depois do fim, outra montagem não anima; desmontar antes do fim e montar de novo anima; duas ao mesmo tempo animam; erro de carga mostra a parada. Zerar o módulo entre os testes (`vi.resetModules()`).

**Novos, de tela (`frontend/e2e/logo.e2e.ts`, nos três aparelhos):**
- Já na conta, abrir: a animação aparece **no portal** e some. Recarregar: aparece de novo.
- Depois do fim: Vagas → Perfil → Vagas, sair e entrar, sem repetir.
- Abrir em Entrar: anima; "Esqueci minha senha" depois do fim não repete.
- Com `reducedMotion: 'reduce'`, a de cima nunca fica visível, e a parada fica.
- App aberto e internet cortada, no site montado e com o service worker ativo: a logo do recado continua carregada (`naturalWidth` maior que zero).
- Só no computador: abrir cada PNG e o `favicon.ico` e ler dois pontos. Em 50% da largura e 5% da altura, preto `#111`; em 49% e 67%, ciano. O ícone antigo tem ciano no primeiro ponto e falha.

**Provar que os testes pegam o erro:** pôr de volta, um por vez, o `logo.svg`, o `icon-maskable-512.png` e o `sem-internet.html` antigos; marcar a animação como terminada no começo; tirar o `motion-reduce:hidden`. Cada um precisa derrubar ao menos um teste. Desfazer tudo e contar no PR.

**Fotos para o Designer:** Entrar, Vagas, Perfil, vazio de Candidaturas e tela sem internet, em claro e escuro, celular e computador; mais os ícones em 16, 32, 180 e o maskable cortado em círculo.

## Out of scope
APAI-33 (nome FastApply nos designs, renomear o `.figcraft`), outros olhos, publicação, cores do app, `package.json`, `.github/`, configuração de testes, API e robô de busca.

## Proibido
Publicar; enviar direto na `main`; force-push; desligar a proteção da `main`; enfraquecer, pular ou apagar teste; mexer em FastApply (pasta, repositório ou contêineres); atualizar ou trocar o branch de `C:\personal-projects\aplica-ai`; usar as portas 5173, 8080 e 5432; Neon; commitar `.env`, segredo ou dado pessoal; mostrar `.env.local`.

## Risk
**Baixo** (`risk:low`). Só portal e imagens; sem dados, API, login ou configuração de testes.
- **Reviewer:** a regra do "terminou" no passo 4 e o ajuste do `url(` no teste, que é o único relaxado.
- **Tester:** abrir já na conta, recarregar, reduzir movimento e nome do cache.
- **Security:** `data:` só no `<img>` da logo, com desenho fixo do repositório; os SVGs não têm script nem endereço externo; a tela sem internet continua sem buscar nada fora.
- **Designer:** salto entre a animada e a parada, 16 px e tema escuro. Se 16 px não agradar, volta ao Designer: o Coder não simplifica o desenho.
- **APAI-45:** a CSP precisa de `img-src 'self' data:`. Só com `default-src 'self'`, a logo parada some. Liberar `data:` **só em imagem**, nunca em script. Conferir as duas logos com a CSP ligada.
- **APAI-33:** vem depois e nunca junto, porque as duas mudam o mesmo `.figcraft`.

**Desfazer:** reverter o PR. O nome do cache volta junto com a página antiga, e o aparelho se atualiza sozinho.
