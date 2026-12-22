# Login com Discord (#5)

**Approved**: 2026-12-14 - user: "aprovado"
**Settled mid-build:** o contrato da #4 entrou na `main` depois da aprovação, com outro formato de erro e com Bearer. Formato: "Manter a RFC 9457". Sessão do portal: "Cookie HttpOnly (Recomendado)", com a parte de autenticação do contrato da #4 ajustada aqui; o formato de erro dele fica para o usuário combinar com o autor. "LEMBRANDO DE SER EM INGLES O CODIGO": AD-005, e as tabelas das doors 1 e 2 passam a `account` e `session`. Depois da revisão, "padronize em ingles": as rotas de login, conta e sessões passam a ter nome em inglês
**Review:** sent at 2904fc3
**Fix pass:** done - `API_ENDERECO` e `DISCORD_SERVIDOR_ID` malformados param a subida junto com as outras variáveis, sem mostrar o valor
**Break the plan:** round 1 - critical: 1 - bloqueio por IP servia para bloquear outras pessoas: pedido forjado deixa de contar e `API_PROXIES` é obrigatória em produção (22, 23). High: 7, todos aceitos - Discord de mentira só em endereço local (11); `pending` ausente definido (9); recusa decidida pelo `code` do Discord e com User-Agent (8, 10); um cookie por tentativa (6, 7); token não é revogado (5); prazo único de 8 s (10); portal e API no mesmo endereço (19)

## Problem

A API só tem `GET /healthz`. Ela não sabe quem faz cada pedido, então não dá para guardar candidaturas, currículo ou respostas sem misturar ou expor dados de pessoas diferentes. A #6 (candidaturas), o pareamento do robô e o MCP estão parados por isso. A evidência é a própria #5: "Sem conta e login, não dá para saber de quem é cada candidatura nem proteger esses dados."

Com esta entrega, quem é membro do Discord da Acelera Dev entra no FastApply com o Discord, vê só o que é seu e encerra o acesso quando quiser. Quem não é membro não entra.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Entrar alguém de fora da Acelera Dev | Só cria sessão com resposta 200 do Discord para o servidor configurado, com o mesmo id de usuário e sem `pending: true`; qualquer outra resposta recusa | 8, 9, 10 |
| Uma conta ver ou mexer em algo de outra | Toda consulta filtra pela conta da sessão dentro do SQL; nenhuma rota recebe o id do dono | 15, 16 |
| Token, código do Discord ou sessão em log, erro ou git | O log guarda só o modelo da rota; erro do Discord vira código próprio, sem corpo nem endereço; `.env` fora do git | 13 |
| Sessão encerrada ou vencida voltar a valer | Encerrar apaga a linha; a consulta da sessão exige `expira_em > now()`; o prazo é fixo, sem renovação | 4, 14, 17 |
| O banco vazado permitir entrar como alguém | O banco guarda só o SHA-256 de um token aleatório de 256 bits; nenhum token do Discord é guardado (door 2) | 5 |
| Link malicioso fazer a pessoa entrar na conta de outro ou parar em site falso | `state` aleatório preso ao navegador por cookie, apagado no uso; o destino é sempre o endereço do portal configurado, nunca vem do pedido | 6, 7, 12 |
| O Discord de mentira funcionar em produção | A API não sobe com `DISCORD_FALSO=true` se o ambiente não for `desenvolvimento` ou se algum endereço não for local; as rotas dele recusam `Host` que não seja local | 11 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| A troca do código usa `POST /api/oauth2/token` com client id e secret, em formulário | doc | https://docs.discord.com/developers/topics/oauth2 |
| O `state` volta igual no retorno | doc | https://docs.discord.com/developers/topics/oauth2 - "we support it and highly recommend that you implement it" |
| `GET /users/@me/guilds/{id}/member` com o escopo `guilds.members.read` devolve o membro da própria pessoa | doc | https://docs.discord.com/developers/resources/user - "a guild member object for the current user" |
| `GET /users/@me` com `identify` devolve `id`, `username`, `global_name` e `avatar`, sem e-mail | doc | https://docs.discord.com/developers/resources/user |
| O convite da comunidade é do servidor `1422738722134298766` | production | 2026-12-14, leitura pública de `GET /api/v10/invites/patk8TbaR` |
| Revogar o token derruba os tokens da mesma autorização; não afeta a sessão do FastApply, que é nossa | doc | https://docs.discord.com/developers/topics/oauth2 - "any active access or refresh tokens associated with that authorization will be revoked" |
| O Discord limita pedidos com 429 e bloqueia o IP após 10.000 pedidos inválidos em 10 minutos | doc | https://docs.discord.com/developers/topics/rate-limits |

Duas coisas não estão na documentação e são conferidas com o Discord de verdade antes de fechar a #5 (Q12):

- **O erro para quem não é membro.** Não abre a porta: só a resposta 200 com o id certo deixa entrar. O `code` decide qual mensagem aparece e se conta para o bloqueio.
- **O campo `pending` nessa resposta.** Se vier `true`, a pessoa é recusada. Se não vier, ela entra, porque a regra é "qualquer membro" (Q3). Em 2026-12-14, o convite público não lista `MEMBER_VERIFICATION_GATE_ENABLED`, sinal de que o servidor não exige aceitar regras hoje.

O token do Discord não é guardado **nem revogado**: revogar derrubaria outro login da mesma pessoa em andamento. Ele é esquecido no fim do pedido.

## Shape

Reaproveita o servidor, a configuração por variáveis e o log de pedidos que já existem, e segue o desenho de login do Screen. As regras que decidem quem entra, o que cada conta vê e quando bloquear ficam em `internal/auth`, testadas com `go test` contra um PostgreSQL de verdade e um servidor HTTP que imita o Discord.

1. `GET /v1/auth/discord` -> `servidor.Novo` (exists) - leva ao pacote `auth`
2. `internal/auth` (new) - confere o bloqueio por IP, cria o `state`, grava num cookie só dessa tentativa e redireciona ao Discord
3. `GET /v1/auth/discord/callback` -> `internal/auth` (new) - confere o `state` contra o cookie dessa tentativa e apaga só ele
4. `internal/discord` (new) - troca o código, lê a pessoa e confere se é membro, tudo em até 8 segundos
5. `internal/auth` (new) - persiste `conta` e `sessao` (door 1, door 2)
6. out: 302 para o portal, com o cookie de sessão ou com `?erro_login=<codigo>`
7. Pedido com cookie -> `internal/auth` (new) - acha a sessão válida, põe a conta no contexto, ou responde 401

```mermaid
sequenceDiagram
    participant N as Navegador
    participant S as servidor.Novo
    participant A as internal/auth
    participant D as internal/discord
    participant B as PostgreSQL
    N->>S: 1. GET /v1/auth/discord
    S->>A: 2. confere bloqueio, cria state
    A-->>N: 302 para o Discord + cookie do state
    N->>A: 3. GET /v1/auth/discord/callback
    A->>D: 4. troca o código, lê pessoa e membro
    D-->>A: membro ou recusa
    A->>B: 5. grava conta e sessao
    A-->>N: 6. 302 para o portal + cookie de sessão
    N->>A: 7. GET /v1/account com o cookie
    A->>B: sessão válida?
    A-->>N: 200 com a própria conta, ou 401
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `conta` passa a existir. A #13 propunha e-mail e senha; passa a ser só Discord |
| stored data | nothing to migrate - o banco nasce aqui |
| readers | nenhum hoje; a #6 e o portal (#16) vão ler a conta da sessão |
| shared code | `servidor.Novo` passa a receber as rotas de login - callers (`grep -rn "servidor.Novo\|Novo("`): `backend/cmd/api/main.go`, `backend/internal/servidor/servidor_test.go` (criterion 20) |
| shared code | `config.Carregar` ganha variáveis obrigatórias - callers: `backend/cmd/api/main.go`, `backend/internal/config/config_test.go` (criterion 19) |
| shared code | `.github/workflows/backend.yml` ganha um PostgreSQL para os testes (criterion 20) |

```mermaid
erDiagram
    CONTA ||--o{ SESSAO : "abre"
```

New: `account` (conta) e `session` (sessão). One-way constraints: `account.discord_id` unique (door 1), `session.token_hash` unique (door 2).

```mermaid
stateDiagram-v2
    [*] --> Valida : login aceito
    Valida --> Encerrada : sair ou encerrar pelo id
    Valida --> Vencida : 7 dias depois do login
    Encerrada --> [*]
    Vencida --> [*]
```

A participação no servidor é do Discord e só é lida no login:

```mermaid
stateDiagram-v2
    [*] --> Fora
    Fora --> Pendente : entra pelo convite
    Pendente --> Membro : aceita as regras
    Fora --> Membro : entra sem regras a aceitar
    Membro --> Fora : sai, é expulso ou banido
```

Sair do servidor não derruba a sessão aberta: ela vale até vencer, no máximo 7 dias (Q2). Voltar ao servidor deixa entrar de novo na mesma conta, pelo `discord_id`.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /v1/auth/discord` | - | redireciona ao Discord | `302`, `429` | anyone |
| `GET /v1/auth/discord/callback` | `code`, `state`, `error` | redireciona ao portal, com `erro_login` se falhar | `302`, `429` | anyone |
| `POST /v1/auth/logout` | - | - | `204`, `401`, `403` | quem tem sessão; sem ela, 401; origem estranha, 403 |
| `GET /v1/account` | - | `id`, `usuario`, `nome`, `foto_url`, `criada_em` | `200`, `401` | quem tem sessão; sem ela, 401 |
| `GET /v1/sessions` | - | lista de `id`, `navegador`, `criada_em`, `expira_em`, `atual` | `200`, `401` | quem tem sessão; sem ela, 401 |
| `DELETE /v1/sessions/{id}` | `id` | - | `204`, `401`, `403`, `404` | a dona da sessão; outra conta recebe 404 |
| `GET /openapi.yaml` | - | contrato OpenAPI 3.1 | `200` | anyone |
| `GET /docs` | - | Swagger UI | `200` | anyone |

Códigos de `erro_login`: `pedido_invalido`, `cancelado`, `codigo_recusado`, `fora_da_comunidade`, `regras_pendentes`, `discord_indisponivel`, `erro_interno`.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Conta | `account(id uuid primary key default uuidv7(), discord_id text not null unique, username text not null, display_name text not null, avatar text, created_at timestamptz not null default now())`, PostgreSQL 18 | `discord_id` como chave primária - prenderia candidaturas e robô ao Discord para sempre |
| 2. Sessão | `session(id uuid primary key default uuidv7(), account_id uuid not null references account on delete cascade, token_hash bytea not null unique, user_agent text not null, created_at timestamptz not null default now(), expires_at timestamptz not null)`; cookie `__Host-fa_sessao` (`fa_sessao` sem HTTPS), `HttpOnly`, `SameSite=Lax`, `Path=/` | JWT - não dá para encerrar antes do prazo sem guardar uma lista, que é esta tabela |
| 3. Erro | `application/problem+json` com `type`, `title`, `status`, `detail` e `codigo` (`sem_sessao`, `nao_encontrado`, `origem_recusada`, `muitas_tentativas`, `erro_interno`) | `{"error":{"code"}}` do PR #23 - formato próprio, sem ferramenta que o entenda |
| 4. Contrato | `backend/api/openapi.yaml` escrito à mão, embutido no programa e conferido por teste contra as rotas e as respostas | swaggo (comentários no código) - gera Swagger 2.0, e o comentário pode mentir sem nenhum teste falhar |
| 5. Banco | `pgx` + `sqlc`, com o código gerado no git; migrações em `backend/internal/database/migrations/NNNNN_name.sql` com `goose`, aplicadas na subida com trava | ORM - esconde a consulta, e a #6 exige conferir o `EXPLAIN` |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Entrar e ver a própria conta (P1)

Com o Discord de mentira, a pessoa entra pelo navegador e vê a própria conta.

**Acceptance Criteria**

1. WHEN uma pessoa membro conclui o retorno do Discord THEN o sistema SHALL criar a sessão, gravar o cookie e redirecionar com 302 para `PORTAL_URL`
2. WHEN a pessoa com sessão válida pede `GET /v1/account` THEN o sistema SHALL responder 200 com a própria conta
   - sem nome de exibição no Discord → `nome` é o nome de usuário; sem foto → `foto_url` é `null`
3. WHEN a mesma pessoa entra de novo THEN o sistema SHALL manter o mesmo `id` de conta e atualizar `usuario`, `nome` e foto
   - dois primeiros logins ao mesmo tempo → uma conta só
4. IF o pedido chega a uma rota protegida sem sessão, com sessão desconhecida ou vencida THEN o sistema SHALL responder 401 com `codigo` `sem_sessao`
   - vence em 1 segundo → 200; venceu há 1 segundo → 401; usar a sessão não muda o `expira_em`, que é o login mais 7 dias
5. The sistema SHALL guardar no banco só o SHA-256 do token da sessão, e nenhum token do Discord

### S2: Só entra quem é da comunidade (P1)

O Discord de verdade decide quem entra, e cada recusa volta ao portal com um código.

**Acceptance Criteria**

6. WHEN a pessoa abre `GET /v1/auth/discord` THEN o sistema SHALL redirecionar ao Discord com os escopos `identify guilds.members.read` e um `state` novo, preso ao navegador por um cookie de 10 minutos só dessa tentativa
   - duas abas abertas ao mesmo tempo → as duas conseguem entrar
7. IF o `state` falta ou não tem o cookie correspondente no navegador THEN o sistema SHALL voltar ao portal com `erro_login=pedido_invalido`, sem chamar o Discord e sem criar sessão
8. IF o Discord responde à consulta de membro com o `code` 10004 ou 10007 THEN o sistema SHALL voltar com `erro_login=fora_da_comunidade`, sem criar conta nem sessão
   - a resposta é a mesma para quem já teve conta e para quem nunca teve
9. IF a resposta de membro traz `pending: true` THEN o sistema SHALL voltar com `erro_login=regras_pendentes`, sem criar conta nem sessão; sem o campo, a pessoa entra
10. IF o Discord recusa o código THEN o sistema SHALL voltar com `erro_login=codigo_recusado`; IF as chamadas somadas passam de 8 segundos, ou ele responde 429, 5xx, 401, outro 403 ou 404, um formato inesperado ou um membro com outro id, THEN `erro_login=discord_indisponivel`; nos dois casos, sem sessão
    - a pessoa cancela na tela do Discord → `erro_login=cancelado`
11. IF `DISCORD_FALSO=true` com `API_AMBIENTE` diferente de `desenvolvimento`, ou com `API_ENDERECO`, `API_URL_PUBLICA` ou `PORTAL_URL` que não seja `localhost` ou `127.0.0.1`, THEN a API SHALL recusar a subida e dizer o motivo
    - no ar com `DISCORD_FALSO=true`, um pedido de login com `Host` que não seja local → 403
12. The sistema SHALL redirecionar o retorno só para `PORTAL_URL`, ignorando qualquer destino vindo no pedido
13. WHEN um login termina, com sucesso ou com erro, THEN os logs SHALL não conter o código, o `state`, os tokens do Discord, o client secret nem o token da sessão
    - inclui a falha de rede com o Discord e a falha do banco

### S3: Sair e controlar os acessos (P1)

A pessoa sai, vê onde está logada e encerra só o que é dela.

**Acceptance Criteria**

14. WHEN a pessoa usa `POST /v1/auth/logout` THEN o sistema SHALL responder 204, apagar o cookie e recusar a sessão antiga com 401; as outras sessões dela continuam valendo
15. WHEN a pessoa pede `GET /v1/sessions` THEN o sistema SHALL listar só as sessões válidas da própria conta, da mais nova para a mais antiga, com `atual: true` só na do pedido
16. IF a pessoa pede `DELETE /v1/sessions/{id}` com o id de outra conta, um id que não existe ou um id malformado THEN o sistema SHALL responder o mesmo 404 `nao_encontrado`, e a sessão da outra conta continua valendo
17. WHEN a pessoa encerra uma sessão própria pelo id THEN o sistema SHALL responder 204, e aquela sessão passa a receber 401
18. IF um `POST` ou `DELETE` do navegador vem de uma origem que não é a da API nem a do portal THEN o sistema SHALL responder 403 `origem_recusada` sem executar

### S4: A API continua simples de subir e de verificar (P1)

Quem clona o repositório sobe a API com banco e entra, sem credencial do Discord.

**Acceptance Criteria**

19. IF falta uma variável obrigatória ou ela é inválida THEN a API SHALL parar e citar todas as variáveis com problema, sem mostrar valores
    - banco fora do ar → para e diz que não conectou, sem mostrar o endereço nem a senha; `API_URL_PUBLICA` e `PORTAL_URL` precisam ter o mesmo nome de host; em `producao`, precisam ser `https` e a mesma origem, e `API_PROXIES` é obrigatória
20. WHEN o repositório recém-clonado segue o `backend/README.md` THEN a API SHALL subir com o banco e o Discord de mentira, e a verificação do GitHub SHALL rodar os testes contra um PostgreSQL de verdade
    - `GET /healthz` continua respondendo 200; subir duas cópias ao mesmo tempo aplica cada migração uma vez só

### S5: Bloqueio por muitas tentativas (P1)

Dez erros do mesmo IP bloqueiam novas tentativas por um tempo.

**Acceptance Criteria**

21. IF o mesmo IP soma 10 erros de login em 15 minutos THEN o sistema SHALL responder 429 `muitas_tentativas`, com `Retry-After`, a toda nova tentativa desse IP por 15 minutos
    - 9 erros → a próxima passa; outro IP → passa; passados 15 minutos → passa; IPv6 conta por bloco /64
22. The sistema SHALL contar como erro só `codigo_recusado` e `fora_da_comunidade`, e não contar `pedido_invalido`, `regras_pendentes`, `cancelado`, `discord_indisponivel` nem `erro_interno`; um login com sucesso SHALL zerar a contagem do IP
23. WHERE `API_PROXIES` é maior que zero, o sistema SHALL usar o IP que está nessa posição, contada do fim do `X-Forwarded-For`; com zero, ou com menos posições que o configurado, SHALL usar o IP da conexão
24. WHILE o IP está bloqueado, as rotas que usam uma sessão já aberta SHALL continuar funcionando

### S6: Documentação no Swagger (P1)

Quem for usar a API abre `/docs`, lê cada rota e testa ali mesmo.

**Acceptance Criteria**

25. WHEN alguém abre `GET /docs` THEN o sistema SHALL mostrar o Swagger UI com as rotas da tabela `Surface` e `/healthz`, sem buscar nada de outro site
26. The contrato SHALL descrever todas as rotas `/v1` registradas, com cada status e exemplo de erro; um teste SHALL falhar se uma rota ou resposta divergir dele
27. The `PRODUTO.md` SHALL registrar como decididos o login só pelo Discord da Acelera Dev, o PostgreSQL e a API REST com OpenAPI

## Out of scope

| Excluded | Why |
| --- | --- |
| Telas de login no portal | a #5 diz que pedem um card do Frontend |
| Recuperar senha (#17) | sem senha, não há o que recuperar; fechar a #17 é decisão do time |
| Pareamento do robô | é outra credencial, descrita na #13 |
| Exportar e apagar a conta | previsto na #13, pede card próprio |
| Limite de tentativas somado entre várias cópias da API | o contador fica na memória de cada cópia; hoje roda uma só |
| `request_id` e recuperação de `panic` | são da #18 |
| Publicar a API na internet | nenhum card desta entrega pede. Quem publicar precisa fechar o acesso direto à API por fora da Vercel: por ele, dá para forjar o `X-Forwarded-For` e escapar do bloqueio por IP |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| O que a pessoa vê ao sair da comunidade | conferência só no login, sessão fixa de 7 dias | escolhido pelo usuário | y |
| Portal e API em domínios diferentes | a Vercel repassa `/v1` para a API no mesmo endereço, sem CORS; o repasse entra com a #16, e o retorno cadastrado no Discord usa o endereço do portal | escolhido pelo usuário: cookie `Lax` não funciona entre sites diferentes | y |
| Swagger em produção | `/docs` fica aberto | escolhido pelo usuário: o código e o contrato já são públicos | y |
| `.specs/` no git | vai junto no commit | o alinhamento do Discord ficou sem registro uma vez; escolhido pelo usuário, para o time ler o motivo | y |

**Open questions:** none - all resolved or logged above. Q12 conferida em 2026-12-14 com o Discord de verdade: a conta membro entrou; a conta de fora voltou com `erro_login=fora_da_comunidade`, sem criar conta, o que confirma que o Discord responde com o `code` 10004 ou 10007. O login não registra a resposta do Discord, então não se sabe se `pending` aparece; nos dois casos a regra da Q3 vale.

## Answers

- Q0 forma de login: "Só que a idéia é ser login pelo discord e só quem pode entrar são pessoas que fazem parte da comunidade aceleradev do discord" - criteria 1, 8 / AD-001
- Q1 Discord combinado com o time: "vai ser só discord, foi um alinhamento que fizemos e esquecemos de registrar" - criteria 8, 27 / AD-001
- Q2 quem sai do servidor: "Perde em até 7 dias (Recomendado)" - criteria 4, 5
- Q3 quem entra: "Qualquer membro (Recomendado)" - criteria 1, 9
- Q4 banco: "PostgreSQL + pgx + sqlc (Recomendado)" - criteria 20, 27 / AD-002
- Q5 formato de erro: "RFC 9457, da #13 (Recomendado)" - criteria 4, 16, 18, 21 / AD-003
- Q6 muitas tentativas: "10 erros em 15 min (Recomendado)" - criteria 21, 22
- Q7 isolamento: "Listar e encerrar sessões (Recomendado)" - criteria 15, 16, 17
- Q8 aplicativo do Discord: "é a mesma ideia daqui, tem o login com discord e tal: https://github.com/willradoux/screen." e "Crio um do FastApply (Recomendado)" - criteria 6, 11
- Q9 o que nunca pode acontecer: "Lista completa (Recomendado)" - criteria 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17
- Q10 dados guardados: "Sem e-mail (Recomendado)" - criteria 2, 6, 15
- Q11 entrega: "faça commit local e faça push na branch, tire as referencias de co-author do claude. Aí eu abro o PR no github" - AD-004
- Q6b contagem de erros, depois da revisão do plano: "Só tentativas reais (Recomendado)" - criteria 22
- Q13 endereço em produção: "Mesmo endereço (Recomendado)" - criteria 19 / Assumptions
- Q14 Swagger em produção: "Aberta (Recomendado)" - criteria 25 / Assumptions
- Q15 plano no git: "Sim, vai junto (Recomendado)" - Assumptions
- Swagger: "pra essa api eu gostaria que vc utilzasse Swagger pra documentação dos enpoints" - criteria 25, 26

## Differences from the source

None - the request came with no screen to match

## Sources

- https://github.com/lucasmarujo/FastApply/issues/5 - binding - critérios de aceite, adaptados ao Discord pelas respostas acima
- https://github.com/lucasmarujo/FastApply/issues/13 - non-binding - user: "vai ser só discord, foi um alinhamento que fizemos e esquecemos de registrar" - stack e formato de erro
- https://github.com/willradoux/screen - non-binding - user: "é a mesma ideia daqui, tem o login com discord e tal" - fluxo de login e Discord de mentira
