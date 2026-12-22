verified_sha: 2904fc342cd63385c087415cd2bc454933b0414b
fix_pass_sha: a122770b4a2b2f0c43b6874e3cbb4768b760eb51

# Review: Login com Discord (#5)

**Veredito:** faz o que o pedido e as respostas pedem, com um desvio confirmado no critério 19 (baixo impacto: só afeta a subida com configuração errada). Nenhum caminho encontrado em que alguém de fora entra, uma conta vê dados de outra, uma sessão encerrada volta a valer ou um segredo vai para o log. O login com o Discord de verdade não foi conferido: a Q12 continua bloqueando a ida ao ar.

**Como foi conferido:** leitura de todo o código; `go vet` e `go test ./...` sem falhas (resultado dos testes veio do cache do Go); a API rodando em `127.0.0.1:8080` com o Discord de mentira e um banco descartável (`review_tmp`, já apagado), com pedidos por `curl` e `/docs` aberto no Chrome. Não há telas capturadas, então não há tabela de inventário.

Visto com a API no ar: login de membro, mesma conta em dois logins, `next=http://evil` ignorado, 404 igual para sessão alheia, inexistente e malformada, 403 de outra origem sem executar, sair recusando só a sessão antiga, 403 para `Host` estranho, 429 com `Retry-After: 900` depois de 10 recusas com a sessão aberta ainda em 200, e nenhum `state` ou código no log.

## Findings

1. **`API_ENDERECO` e `DISCORD_SERVIDOR_ID` inválidas passam pela conferência (critério 19).** O critério pede parar, citar todas as variáveis com problema e não mostrar valores. `backend/internal/config/config.go` só confere se elas estão vazias (o formato de `API_ENDERECO` só é conferido com `DISCORD_FALSO=true`).
   - Probe A: `API_ENDERECO=segredo-abc`, `DISCORD_FALSO=false`, resto válido. Retornou `abrir a porta: listen tcp: address segredo-abc: missing port in address`: mostra o valor e não diz o nome da variável. Isso acontece depois de conectar e migrar o banco.
   - Probe B: o mesmo, com `API_AMBIENTE=x`. Citou só `API_AMBIENTE`; `API_ENDERECO` ficou de fora da lista.
   - Probe C: `DISCORD_SERVIDOR_ID=nao-numero`, `DISCORD_FALSO=false`. Retornou `API no ar`. Pela leitura, ninguém conseguiria entrar, e o portal mostraria uma falha do Discord no lugar do erro de configuração.

## Notes

- Q12 em aberto: falta entrar no Discord de verdade com uma conta membro e uma de fora, e anotar o `code` e o `pending`.
- `BANCO_URL` malformada também não entra na lista conjunta do critério 19: só aparece depois, como "não foi possível conectar", citando a variável e sem o valor (leitura, não testado).
- Tentativas já em andamento quando a décima recusa chega não são barradas, e um sucesso entre elas apaga o bloqueio recém-criado (`attempts.go`, `succeed`); o limite não é exato sob pedidos paralelos (não testado).
- `backend/README.md` avisa só de `API_PROXIES` menor que o real; maior que o real também é ruim, porque a API passa a ler uma posição do `X-Forwarded-For` escrita por quem chama, e o bloqueio pode ser contornado.
- Se o proxy escrever `IP:porta` no `X-Forwarded-For`, a leitura falha e a API usa o IP da conexão, ou seja, todos dividem o mesmo limite; conferir na hospedagem escolhida.
- Rota inexistente responde 404 em `text/plain`, padrão do Go, e não no formato da RFC 9457 (visto em `GET /v1/nada`).
- O 403 do Discord de mentira para `Host` não local não está no contrato em `/v1/auth/discord`, `/v1/auth/discord/retorno`, `/v1/conta` e `GET /v1/sessoes`; só ocorre em desenvolvimento.
- O critério 8 fala só no `code` 10004 ou 10007; o código exige também status 403 ou 404. Com outro status, a pessoa é recusada como `discord_indisponivel` e não conta para o bloqueio.
- Entrar de novo no mesmo navegador encerra a sessão anterior dele, mesmo que seja de outra conta; faz sentido, mas não está nos critérios.
- A autorização usa `prompt=none`, comportamento do Discord que não está na tabela `External behavior`; conferir junto com a Q12.
- Com o banco fora do ar durante o uso, o log pode trazer host, usuário e nome do banco no erro do `pgx`, sem senha; o critério 19 só cobre a subida (leitura, não testado).
- O contrato de candidaturas já usa a sessão por cookie, mas mantém o outro formato de erro; registrado no plano como pendência com o autor.
