# App instalável

O portal pode ser instalado na tela inicial do celular e abre em tela cheia. Sem internet, mostra uma tela própria. O aparelho não guarda nenhum dado da conta: o cache do app tem um arquivo só, `/sem-internet.html`.

## Como instalar

O botão fica em **Perfil**, na linha "AplicaAi na tela inicial" de "Sua conta".

| Onde | O que o "Instalar" faz |
|---|---|
| Chrome no Android, e Chrome ou Edge no computador | Abre a confirmação do navegador |
| iPhone e iPad | Mostra o passo a passo, porque o site não pode instalar sozinho |
| App já instalado, ou navegador que não instala | A linha não aparece |

O Chrome só oferece a instalação depois de um toque e de uns 30 segundos de uso. A linha pode aparecer com o Perfil já aberto.

## Versão nova

- O app não fica guardado no aparelho. A versão nova chega na próxima abertura, sem reinstalar.
- Quem está com o app aberto continua onde está, e nada do que escreveu é apagado.
- Se a pessoa entra em uma tela cujo arquivo a publicação tirou do ar, o app recarrega sozinho, no máximo uma vez por minuto.

**Regra para a API:** o iPhone pode manter o app aberto por dias. Toda mudança na API precisa funcionar também com o portal da versão anterior.

## Mudar a tela sem internet

A página é `frontend/public/sem-internet.html`, com tudo dentro dela. Ao mudar qualquer coisa ali, troque o nome do cache em `frontend/public/sw.js`. São os 8 primeiros caracteres do SHA-256 da página. Se esquecer, o teste `service-worker.test.ts` falha e mostra o valor certo.

## Desligar o service worker

O service worker é o arquivo `sw.js`, que o navegador guarda e usa para mostrar a tela sem internet. **Apagar o arquivo não desliga:** o antigo continua funcionando nos aparelhos. Reverter o PR também não basta.

1. Em `frontend/`, copie `sw-desligar.js` por cima de `public/sw.js`.
2. Publique, com a autorização de sempre.
3. Deixe no ar até a próxima versão boa. Cada aparelho se limpa quando abre o app.

Os testes de `sw.js` em `service-worker.test.ts` falham com essa troca, porque conferem o `sw.js` normal. Resolva isso no PR da emergência, sem apagar os testes.

Depois de voltar ao `sw.js` normal, quem estava com outra aba do app aberta pode só ter a tela sem internet de volta na segunda abertura.

## Trocar o ícone

As fontes dos ícones com fundo inteiro ficam em `design/marca/`. As imagens usadas ficam em `frontend/public/assets/`.

- **Antes da primeira publicação:** basta trocar as imagens, com os mesmos nomes e tamanhos.
- **Depois dela, no Android:** use um nome de arquivo novo no manifesto. Com o mesmo nome, o Chrome 144 ou mais novo entende que nada mudou. A pessoa pode ter de aceitar a troca ([Chrome](https://developer.chrome.com/blog/improvements-to-web-app-updates)).
- **Depois dela, no iPhone:** segundo relatos, o ícone antigo fica até a pessoa remover o app e adicionar de novo ([WebKit](https://bugs.webkit.org/show_bug.cgi?id=216197)). Falta conferir em aparelho.

## Conferir em aparelho de verdade

Os testes automáticos usam aparelhos simulados. **Esta lista ainda não foi feita em aparelho nenhum.** Ela fica para a APAI-45, no ambiente DEV, com HTTPS e conta de teste.

- [ ] **Android:** "Instalar" aparece, instala, o ícone não é cortado e a linha some dentro do app.
- [ ] **iPhone:** o passo a passo confere com o Safari atual. No iOS 26, Compartilhar pode estar dentro de "•••". Se o texto precisar mudar, passa pelo Designer.
- [ ] **Tela:** tela cheia, recorte, barra de baixo, girar, teclado, claro e escuro.
- [ ] **Modo avião:** a tela própria aparece, e "Tentar de novo" volta ao app.
- [ ] **Links de convite e de nova senha, com o app instalado:** no iPhone, o link deve abrir no Safari, e o app pode pedir login de novo. O código continua valendo uma vez.
- [ ] **Versão nova:** publicar com o app aberto, fechar e abrir. Ela chega sem reinstalar.
- [ ] **Contas:** sair e entrar com outra conta.

## Para a publicação (APAI-45)

| Endereço | `Cache-Control` |
|---|---|
| `/`, `/index.html`, `/sw.js`, `/sem-internet.html`, `/assets/site.webmanifest` | `public, max-age=0, must-revalidate` |
| `/assets/*` | O mesmo. Não use `immutable`: ícones de nome fixo ficam na mesma pasta |
| `/v1/*` | `no-store` |

Esses valores e a CSP (regra que diz o que a página pode rodar ou abrir) estão no `vercel.json`, e os testes conferem. O passo a passo está em [publicar.md](publicar.md).

A CSP autoriza, pelo resumo do conteúdo, os scripts que ficam dentro de `index.html` e de `sem-internet.html`: ao mudar um deles, troque o resumo no `vercel.json`. Ela também inclui `img-src 'self' data:` (só para imagens, nunca para scripts), por causa da logo parada embutida no código.
