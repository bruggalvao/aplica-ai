# Plan APAI-31 — App instalável no celular

Spec: `specs/002-app-instalavel.md` (critérios 5 a 9) · Jira: [APAI-31](https://projectsbgg.atlassian.net/browse/APAI-31) · Branch: `feat/APAI-31-app-instalavel` · Base: `origin/main` em `50bb74e` · Só portal · Um PR · `risk:high`

## Goal

A pessoa instala o AplicaAi na tela inicial do iPhone ou do Android e usa em tela cheia, sem o aparelho guardar nenhum dado da conta.

## Success criteria

- [ ] **5:** no Android, o Perfil tem "Instalar". No iPhone, o mesmo lugar abre o passo a passo. Some dentro do app instalado e em navegador que não instala.
- [ ] **6:** nome, ícones (cheio no iPhone, maskable no Android), cores e área segura certos. Nada embaixo do recorte nem da barra do iPhone.
- [ ] **7:** sem internet, tela própria com "Tentar de novo". O cache do app tem **um** arquivo: `/sem-internet.html`.
- [ ] **8:** versão nova chega sem reinstalar, sem apagar formulário aberto.
- [ ] **9:** nenhum pedido sai para o Google.
- [ ] Links de convite e de nova senha abrem com e sem o service worker, e o código não vai para cache nem log.
- [ ] Spec 002 com `Status: Aprovada pelo usuário em 26/12/2026`.

## O que já existe e o que falta

| Peça | Hoje | Falta |
|---|---|---|
| Manifesto | Nome, `standalone`, ícones 192 e 512 | `id`, ícone maskable, fundo `#f3f3f0` do DESIGN (está `#f4f4f4`) |
| Ícones | Cantos transparentes (medido nos três) | Cheio no iPhone, maskable no Android |
| Área segura | Barra de baixo, painéis, vaga aberta | `viewport-fit=cover`, topo, lados, avisos, telas de entrada, folga do conteúdo |
| Fontes | Google | Geist e Outfit no próprio app |
| Service worker, tela sem internet, instalação | Nada | Tudo |

## Files to read first

- `docs/visuals/design-v1/` (`instalar`, `perfil`, `estado-sem-internet`, `estado-vazio`), `docs/DESIGN.md`
- `frontend/index.html`, `public/assets/site.webmanifest`, `vite.config.ts`, `playwright.config.ts`
- `src/main.tsx`, `App.tsx`, `index.css`, `telas/Perfil.tsx` (`SuaConta`, `LinhaDaConta`, comentário de `excluindo`)
- `componentes/`: `Barra`, `Topo`, `Acesso`, `Avisos`, `Pergunta` (`MOLDURA`, `MIOLO`, `TITULO`), `ui/BotaoRedondo`
- `estado/tutorial.ts` (comentário sobre `esquecerDados()`), `estado/rota.ts`, `testes/icones.test.ts`, `e2e/api.ts`

## Decisões

### Service worker (arquivo do navegador que responde quando não há rede)

1. **Código próprio em `frontend/public/sw.js`, sem biblioteca.** São umas 20 linhas. `vite-plugin-pwa` e Workbox existem para guardar o app inteiro, que é o que não queremos, e trariam dependência nova. O endereço `/sw.js` nunca muda nem ganha número.
2. **O que ele faz, e só isto:**
   - **Instalar:** guarda `/sem-internet.html`, pedido com `cache: 'reload'`, e chama `skipWaiting()`.
   - **Ativar:** apaga os outros caches que começam com `aplicaai-` e chama `clients.claim()`.
   - **Abrir página** (`request.mode === 'navigate'`): tenta a rede. Se ela falhar, devolve a página guardada. Resposta de erro do servidor passa como veio.
   - **Todo o resto, e qualquer endereço `/v1/`:** sai da função sem `respondWith` e sem cache.
3. **O app em si não fica guardado.** Por isso a versão nova chega em cada abertura. O preço é não abrir sem internet, que é o que a spec pede.
4. **O código do convite chega ao service worker.** Medido no Chromium e no WebKit: `request.url` inclui o `#convite/...`. O servidor não vê. Então, no `sw.js`: nenhum `console`, nenhum `cache.put`, nenhum uso de `request.url` além de ler o caminho, nenhum `postMessage`. A única chave de cache é a constante `/sem-internet.html`.
5. **Nome do cache:** `aplicaai-` mais os 8 primeiros caracteres do SHA-256 da página, com `\r\n` trocado por `\n`. Um teste recalcula e falha se alguém mudar a página e esquecer o nome.
6. **Registro em `main.tsx`, só no site montado** (`import.meta.env.PROD`), depois do `load`, com `updateViaCache: 'none'`. Se falhar, o app segue normal, sem aviso.
7. **`frontend/public/sem-internet.html` é uma peça só:** estilo, desenho e script dentro dela.
   - Textos do desenho: "Você está sem internet", "Suas vagas aparecem quando a conexão voltar." e "Tentar de novo" (`location.reload()`, que mantém o endereço).
   - Segue claro, escuro e o tema salvo em `fastapply:aparencia`. Só lê esse item.
   - Usa a fonte do sistema: as do app não estão guardadas. É a única diferença do desenho, e o Designer confere na foto.

### Versão nova e emergência

8. **Quem está com o app aberto continua onde está.** O service worker novo assume sozinho e **não recarrega** a página. Medido nos dois motores: um campo preenchido continuou preenchido. A versão nova do app entra na próxima abertura ou recarga. Não há aviso de "nova versão".
9. **Tela que sumiu na publicação.** Vagas, Candidaturas, Perfil e Convidados são baixados só quando a pessoa entra neles. Medido: se o arquivo antigo não existe mais, **o app inteiro fica em branco**. Ouvir `vite:preloadError` em `main.tsx` e recarregar.
   - Trava: hora da última recarga em `sessionStorage['aplicaai:recarregou']`. Só recarrega se passou mais de 1 minuto. Sem isso, um arquivo quebrado vira volta infinita.
   - Não apaga formulário: só acontece ao trocar de tela, quando o rascunho do Perfil já se perderia. Convite, nova senha e Entrar vêm no arquivo principal e nunca passam por aqui.
10. **Desligar um service worker quebrado:** apagar o arquivo **não resolve**. Medido: com `/sw.js` em 404, o antigo continua ligado. O caminho é publicar outro conteúdo no mesmo endereço.
    - Deixar pronto `frontend/sw-desligar.js`, **fora de `public/`**: apaga os caches `aplicaai-` e se remove, sem recarregar a página. Medido: registro e cache zerados, formulário intacto.
    - Uso: copiar por cima de `public/sw.js` e publicar. O arquivo fica no ar até a próxima versão boa.
11. **Regra para a API daqui para frente:** o iPhone pode manter o app aberto por dias. Uma mudança na API precisa funcionar também com o portal anterior. Escrever isso no documento novo.

### Instalação

12. **`src/estado/instalacao.ts`** guarda o `beforeinstallprompt` com `preventDefault()`. `main.tsx` liga isso **antes** de o React montar, porque o evento não se repete. Cada evento serve para um toque.
13. **Linha "AplicaAi na tela inicial" em "Sua conta", entre Aparência e a última:**

    | Situação | O que mostra |
    |---|---|
    | Aberto como app (`display-mode: standalone` ou `navigator.standalone === true`) | Nada |
    | O evento chegou (Android com Chrome, e também Chrome ou Edge no computador) | "Instalar", que abre a confirmação do navegador |
    | `'standalone' in navigator`, sem estar instalado (iPhone e iPad) | "Instalar", que abre o passo a passo |
    | Outro navegador | Nada |

    Some depois de `appinstalled` e depois de aceitar ou recusar. Volta se o navegador mandar outro evento.
    O Chrome só manda o evento depois de um toque e uns 30 segundos de uso, então a linha pode aparecer com o Perfil já aberto. Não é defeito.
14. **Passo a passo em painel, não em tela nova:** `MorphDialog` com `MOLDURA` e fechar em `BotaoRedondo` de 44 px. Textos do desenho: "AplicaAi na tela inicial", "Abre como um aplicativo, sem loja.", "Abra este site no Safari", "Toque em Compartilhar", "Escolha Adicionar à Tela de Início". O estado fica em `Perfil`, junto de `excluindo`, e não em `SuaConta`.
15. **É estado do aparelho, não da conta.** Fica fora de `esquecerDados()`, com comentário, como em `tutorial.ts`. Nada vai para `localStorage`.

### Aparência

16. **Manifesto:** acrescentar `"id": "/"`, fundo `#f3f3f0` e o terceiro ícone. Manter `start_url`, `scope`, `standalone` e `theme_color`. Não mudar o nome nem o lugar do arquivo.
17. **Ícones do bumerangue de hoje, com fontes em `design/marca/`:**

    | Arquivo | Como |
    |---|---|
    | `apple-touch-icon.png`, 180 | Fundo `#00EFFB` até a borda, sem transparência, sem canto redondo |
    | `icon-maskable-512.png`, novo | Mesmo fundo, bumerangue em `translate(103.1 132.4) scale(0.42)`, `purpose: "maskable"` |
    | `icon-192.png` e `icon-512.png` | Como estão, com `purpose: "any"` |

    Com 0,42, o desenho fica a 197 px do centro, dentro dos 205 que o Android garante. No tamanho atual passaria.
18. **A troca pelo robozinho (APAI-34) fica só nas imagens:** mesmos nomes, mesma lista no manifesto e o mesmo teste de tamanho. **Ela precisa sair antes da primeira publicação.** Depois disso, ícone já instalado não muda só com a troca da imagem:
    - **Android:** desde o Chrome 144, com o mesmo nome de arquivo o Chrome entende que nada mudou. É preciso nome novo, e a pessoa pode ter de aceitar a troca ([Chrome](https://developer.chrome.com/blog/improvements-to-web-app-updates)).
    - **iPhone:** o relato conhecido é que o ícone antigo fica até a pessoa remover e adicionar de novo ([WebKit](https://bugs.webkit.org/show_bug.cgi?id=216197)). Conferir em aparelho.
19. **Área segura:** `viewport-fit=cover` e `env(safe-area-inset-*)` no `Topo`, nos lados, na `Barra`, no `#avisos`, em `Acesso` e no tutorial. Onde não há recorte, nenhuma medida muda:
    - `main`: de `108px` para `calc(92px + max(16px, env(safe-area-inset-bottom)))`.
    - `#avisos[data-embaixo]`: de `104px` para `calc(88px + max(16px, env(safe-area-inset-bottom)))`.
    - `#avisos` no topo: `max(12px, env(safe-area-inset-top))`.
20. **Fontes:** copiar `Geist.ttf` e `Outfit.ttf` de `design/fonts` para `frontend/src/fontes/`, com `@font-face`, faixa de peso `100 900` e `font-display: swap`. Tirar os três links do Google.
    - **Licença:** as duas são SIL Open Font License 1.1, que permite servir junto do app. Incluir `OFL-Geist.txt` e `OFL-Outfit.txt` ao lado, do repositório oficial `google/fonts`. Não converter nem renomear os arquivos.
    - Somam 136 KB e têm todos os acentos do português. ✓, ✕, ▼ e setas não estão nelas e usam a fonte do aparelho.
    - JetBrains Mono sai junto com `--font-mono`: nenhuma tela usa.

### Cache na publicação

21. **Nada muda em `frontend/vercel.json` nesta PR.** Hoje ele só diz `"framework": "vite"` e já **não** aponta para o servidor antigo. A APAI-45 grava e confere no ar:

    | Endereço | `Cache-Control` |
    |---|---|
    | `/`, `/index.html`, `/sw.js`, `/sem-internet.html`, `/assets/site.webmanifest` | `public, max-age=0, must-revalidate` |
    | `/assets/*` | O mesmo. **Não** usar `immutable`: ícones de nome fixo moram na mesma pasta |
    | `/v1/*` | `no-store`, que a API já manda nas rotas da conta |

## Steps

1. **Testes de unidade primeiro:** quatro linhas da tabela, evento usado uma vez, recusa, `appinstalled`, sair da conta não mexe na instalação, trava da recarga, nome do cache, `sw.js` sem `console` e sem `cache.put`, manifesto e ícones.
2. **Base dos testes de tela** (ver abaixo) e `e2e/app-instalado.e2e.ts`, falhando.
3. Service worker, página sem internet, registro, recarga única, `sw-desligar.js`.
4. Instalação: estado, linha e painel.
5. Manifesto, ícones, área segura e fontes.
6. `docs/app-instalavel.md`: roteiro de aparelho real, como desligar o service worker, regra da decisão 11 e a do ícone.
7. Status da spec 002 e cópia deste plano em `plans/APAI-31.md`.
8. Fotos para o Designer: Perfil e passo a passo no iPhone, Perfil no Android, sem internet no claro e no escuro, telas de entrada com área segura.

## Testes de tela

**Os 531 atuais não mudam de comportamento.** Eles usam o Vite de desenvolvimento, onde o service worker não é registrado. Não precisam de `serviceWorkers: 'block'`.

**Os novos precisam do site montado, com servidor próprio do teste:**

- **`e2e/montar.ts` em `globalSetup`** roda `vite build` uma vez, em `node_modules/.site-montado`, com `NODE_ENV=production`. Leva cerca de 2 segundos. Montar dentro de cada grupo de testes falhou no ensaio, porque o Vite recusa duas montagens juntas.
- **Um servidor `node:http` por teste,** em porta livre e só em `127.0.0.1`. Ele entrega a pasta, responde `/v1`, guarda os pedidos, liga, desliga e troca o `sw.js`.
- **Não usar `page.route` para `/v1` neste arquivo.** Medido no WebKit: com o service worker no controle, o pedido passa por fora da simulação.
- **Nunca usar `vite preview`.** Ele repassa `/v1` para a porta 8080, que é do FastApply. Junto com o item anterior, um teste chegaria a uma API de verdade.
- `/v1` sem resposta combinada devolve 404 e derruba o teste no fim, como em `e2e/api.ts`.
- Para esperar a troca de versão, repetir só `caches.keys()`. Abrir o cache durante a troca recria o antigo.

**Casos novos:**

1. Servidor desligado com `#convite/...` e `#nova-senha/...`: tela própria, mesmo endereço, "Tentar de novo" volta ao app.
2. Entrar, usar, sair e entrar com outra conta: Cache Storage só tem `/sem-internet.html`, e nenhum código aparece nele nem nos pedidos ao servidor.
3. `/v1` com o servidor desligado: falha, sem resposta guardada.
4. Service worker novo com campo preenchido: cache antigo some, campo continua, página não recarrega.
5. `sw-desligar.js`: nenhum registro, nenhum cache, campo continua.
6. Tela que sumiu: recarrega uma vez. Se continuar sumida, não entra em volta infinita.
7. Nenhum pedido sai da origem do site, e as duas fontes carregam.
8. Perfil com evento simulado, com `navigator.standalone` falso e verdadeiro, e sem nenhum dos dois.
9. Área segura no Android simulado: `Emulation.setSafeAreaInsetsOverride` com 59 e 34 px. Topo, barra, avisos e último cartão ficam livres.

**Ensaio feito em cópia temporária:** uma versão curta dos casos 1 e 4, dez vezes nos três perfis, passaram 60 de 60 em 29 segundos. Com `inicio` e `telas` juntos, também 60 de 60. A suíte inteira não rodou com a mudança. A previsão é somar cerca de 1 minuto aos 10 atuais, dentro do limite de 20. O Coder anota no PR a duração real, os totais e os pulados.

**Teste atual que muda:** `icones.test.ts` passa de 2 para 3 ícones e confere fundo opaco no do iPhone e no maskable. Nenhum é apagado, pulado ou afrouxado.

## Só em aparelho de verdade, depois de publicar com HTTPS

Fica na APAI-45, em DEV, com conta de teste:

- [ ] **Android:** "Instalar" aparece, instala, o ícone não é cortado e a linha some no app.
- [ ] **iPhone:** o passo a passo confere com o Safari atual. No iOS 26, Compartilhar pode estar dentro de "•••". Se mudar o texto, passa pelo Designer.
- [ ] Tela cheia, recorte, barra de baixo, girar, teclado, claro e escuro.
- [ ] Modo avião: tela própria e volta.
- [ ] Convite e nova senha com o app instalado. No iPhone, o link deve abrir no Safari, e o app pode pedir login de novo. O código continua valendo uma vez.
- [ ] Publicar outra versão com o app aberto, fechar e abrir: chega sem reinstalar.
- [ ] Sair e entrar com outra conta.

## Quando parar

Devolver ao PM se: algo de `/v1` precisar de cache; o teste do WebKit ficar instável; a suíte passar de 15 minutos; faltar mudar a API ou `.github/`.

## Proibido

Guardar resposta de `/v1` ou o código do link · `vite-plugin-pwa` ou Workbox · recarregar a página quando o service worker troca · escrever "testado no iPhone" sobre o simulado · usar a logo nova · repetição ou tempo maior para teste passar · mexer em `.github/`, `vercel.json` ou na API · portas 5432, 5173 e 8080 · Neon · publicar.

## Out of scope

Ver vagas sem internet · notificações · loja · aviso de versão nova · logo nova (APAI-34) · CSP e cabeçalhos (APAI-45).

## Risk

**Alto (`risk:high`).** Dois motivos: muda a configuração dos testes de tela (`globalSetup`), regra do `AGENTS.md`; e o service worker fica no aparelho da pessoa, onde reverter o PR não basta (decisão 10).

- **@Security:** decisões 2 e 4, casos 2 e 3, e o servidor de teste só em `127.0.0.1`.
- **@Reviewer:** nenhum caminho com `respondWith` fora de `navigate`, trava da recarga, licenças das fontes, e o diff da configuração com uma linha.
- **@Reviewer e @Security, no log do GitHub:** os 531 de antes rodaram, e os novos também, nos três perfis.
- **@Tester:** recusar e tentar instalar de novo, trocar de conta sem rede, duas abas abertas na troca de versão.
- **@Designer:** fonte do sistema na tela sem internet, painel no lugar da tela inteira e os dois ícones.
- **Desfazer antes de publicar:** reverter o PR. **Depois:** publicar o `sw-desligar.js` no lugar do `sw.js`.

## Recados para os próximos planos

- **APAI-34:** o maskable e o manifesto com 3 ícones já existirão. Lá, só trocar as imagens e conferir a base.
- **APAI-45:** nos testes com os cabeçalhos aplicados, usar o servidor próprio daqui, não a prévia do Vite. Autorizar na CSP os scripts de `index.html` e de `sem-internet.html`.
