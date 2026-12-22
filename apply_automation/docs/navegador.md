# Navegador

`nav <servico> <comando do agent-browser...>`: o [agent-browser](https://github.com/vercel-labs/agent-browser) com um **perfil persistente do Chrome por serviço** e sem as marcas de robô. Cada serviço com login (`linkedin`, `gupy`, `vagas`) tem a própria sessão e o próprio diretório em `NAV_PERFIS/<servico>`, e o login sobrevive ao `close`, ao tempo ocioso (`AGENT_BROWSER_IDLE_TIMEOUT_MS`) e ao reinício da máquina.

## Como usar

- Login: abra o serviço uma vez e entre com a sua conta (`nav linkedin open https://www.linkedin.com/login`). A sessão fica no perfil; a senha nunca é guardada.
- Um perfil só abre num Chrome por vez: use sempre o `nav` (sessão = serviço) e feche com `nav <servico> close` ao terminar.
- Trava órfã: se o Chrome morreu, sobra `SingletonLock` e o Chrome recusa abrir. O `nav` apaga os `Singleton*` quando nenhum processo usa aquele perfil.
- Tela remota em uso: se a `SingletonLock` do perfil for `tela-remota-*`, o `nav` sai com código 3 sem mexer no perfil.
- `NAV_PERFIS=<dir>` troca a pasta base (testes).
- Para importar um estado salvo: `nav <servico> open about:blank`, depois `nav <servico> state load <arquivo.json>`.

## Tela remota e captcha assistido (servidor)

Para quem roda o robô num servidor, sem tela:

- `navegador/tela-remota.sh <servico> [url]`: sobe um container com Xvfb + noVNC só em `127.0.0.1:6080` e abre o Chrome com o perfil do serviço, para um login de verdade. Acesso por túnel SSH (`ssh -L 6080:localhost:6080 <usuario>@<host>`, depois http://localhost:6080/vnc.html). `tela-remota.sh parar` fecha.
- `navegador/tela-captcha.sh subir|link|parar|estado`: o Chrome visível para a pessoa clicar num captcha de uma candidatura já preenchida (`candidatar.mjs enviar --assistido`). O noVNC sai pelo Caddy em `https://<TELA_DOMINIO>/<token>/`, com token secreto no caminho. O domínio vem de `TELA_DOMINIO` ou do arquivo `conectores/tela/dominio` no host.
- `navegador/nav-tela`: o `nav` dentro do container da tela do captcha, via SSH em `AUTOAPPLY_SSH_HOST`.

Na máquina da pessoa, nada disso é preciso: o navegador pode abrir visível.

## Cuidados

- Perfil = sessão logada = credencial. Fica só em `NAV_PERFIS`, com `chmod 700`; nunca no git, em log ou em mensagem, e nunca imprima cookies.
- Não apague um perfil para "consertar": perde o login. Se ele estragar, renomeie e faça um login novo.
