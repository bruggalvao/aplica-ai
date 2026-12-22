# Agendar, remarcar e cancelar entrevistas (#33)

**Approved**: 2026-12-16 - user: "aprovado"
**Settled mid-build:** none
**Review:** sent at 6d6383d
**Fix pass:** done - `de` and `ate` outside the years 1 to 9999 are refused with 400, and the period's length is compared in milliseconds, so a difference that overflowed a Duration no longer passes as a short period (findings 1 and 2); the probes became cases in `TestWrongPeriodsAreRefused`
**Break the plan:** round 1 - critical: 0 - nada a mudar. High: 3. (1) a consulta por período leria todas as entrevistas anteriores da conta, e o teste do `EXPLAIN` passaria: a busca começa em `de` menos 480 minutos, o índice inclui `minutes` e `cancelled`, e o teste conta as linhas lidas (14, door 1). (2) repetir a criação depois de remarcar daria 409: a repetição é comparada com o pedido original guardado em `request_hash` (3, door 1). (3) guardar o instante não protege de uma mudança na regra do fuso antes da entrevista: perguntado (Q8), vale o instante, e o motivo da door 2 foi corrigido

## Problem

A pessoa marca uma entrevista no portal, e ela some ao recarregar a página ou trocar de aparelho. A Agenda, a tela Hoje e o detalhe da candidatura mostram entrevistas de exemplo. A evidência é a #33: "A Agenda, a tela Hoje e o detalhe da candidatura usam entrevistas de exemplo". O Google Agenda (#35) e os convites (#39) também não têm de onde ler nem onde gravar.

Com esta entrega, a API guarda as entrevistas de cada candidatura, com o fuso em que foram marcadas, e devolve as de um período ou de uma candidatura. Ligar o portal a ela é a #37.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Uma conta ver, marcar ou mudar entrevista em candidatura de outra | Toda consulta filtra pela conta da sessão no SQL, e a entrevista aponta para a candidatura pelo par `(application_id, account_id)` (door 1, door 3) | 6, 7, 8 |
| O mesmo envio virar duas entrevistas | `Idempotency-Key` obrigatória e única por conta no banco (door 1) | 3 |
| Uma tela antiga desfazer uma remarcação ou um cancelamento | Remarcar e cancelar exigem a `atualizadaEm` da tela; a linha fica travada durante a mudança | 17, 19 |
| Uma entrevista sumir | Não existe rota de apagar; cancelar só marca, e dá para desfazer | 18 |
| Marcar, remarcar ou cancelar mudar a candidatura ou o histórico de etapas | O pacote de entrevistas não grava em `application` nem em `application_stage` | 20 |
| Título ou horário da entrevista nos logs | O log guarda o modelo da rota, sem endereço nem corpo; a falha do banco registra só a mensagem | 9 |

## External behavior

None - nenhum serviço de fora é chamado. O Google é da #35 e da #39. A lista de fusos é a do Go, embutida no programa.

## Shape

Reaproveita a sessão, a proteção contra outros sites, o formato de erro, as migrações e a leitura de corpo JSON que a #6 deixou prontos. As regras que mudam o resultado, inclusive o que entra num período e a ordem, ficam em `internal/interview` e no SQL dele, testadas com `go test` contra um PostgreSQL de verdade.

1. Pedido com cookie -> `internal/auth` (exists) - acha a sessão, responde 401 sem ela, confere a origem nas rotas que gravam e entrega o id da conta
2. `internal/interview` (new) - confere os campos e o fuso, e responde com o campo errado antes de gravar
3. `internal/interview` (new) - grava, filtra por período e pagina no PostgreSQL, sempre pela conta; persiste `interview` (door 1)
4. out: a entrevista, a página da consulta, ou um erro RFC 9457 com `campos`

```mermaid
sequenceDiagram
    participant P as Portal
    participant A as internal/auth
    participant E as internal/interview
    participant B as PostgreSQL
    P->>A: 1. POST /v1/interviews + Idempotency-Key + cookie
    A->>E: conta da sessão
    E->>E: 2. confere campos e fuso
    E->>B: 3. grava, se a candidatura é da conta
    B-->>E: criada, ou a que já existia com a mesma chave
    E-->>P: 4. 201 criada, 200 repetida, ou erro com o campo
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `entrevista` passa a existir na API e ganha `fuso`, `cancelada` e `atualizadaEm`, que o tipo do portal não tem. Quem lê é `frontend/src/dominio/tipos.ts`; o ajuste é da #37 |
| stored data | nothing to migrate - a tabela nasce aqui; `application` ganha uma restrição única em `(id, account_id)`, que já vale porque `id` é único (door 3) |
| readers | nenhum hoje; o portal passa a ler na #37, e o Google na #35 |
| shared code | a leitura do corpo JSON, dos filtros e da `Idempotency-Key`, a página e as respostas de erro saem de `internal/application` para `internal/request` (AD-008) - callers (`grep -rn "readBody\|refuseFields\|refuseRequest" backend/internal`): `backend/internal/application/application.go`, `backend/internal/application/change.go`, `backend/internal/application/input.go` (criterion 24) |
| shared code | `app.accountRoutes` junta as rotas novas - callers (`grep -rn "accountRoutes" backend/internal`): `backend/internal/app/app.go` (criterion 24) |

```mermaid
erDiagram
    ACCOUNT ||--o{ APPLICATION : "envia"
    APPLICATION ||--o{ INTERVIEW : "tem"
    ACCOUNT ||--o{ INTERVIEW : "marca"
```

New: `interview`, ligada a `application` e a `account`. One-way constraints: `interview.(account_id, idempotency_key)` unique (door 1), `interview.(application_id, account_id)` references `application.(id, account_id)` (door 1, door 3).

```mermaid
stateDiagram-v2
    [*] --> Marcada : marcar
    Marcada --> Marcada : remarcar
    Marcada --> Cancelada : cancelar
    Cancelada --> Marcada : desfazer o cancelamento
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /v1/interviews` | cabeçalho `Idempotency-Key`; `candidaturaId`, `titulo`, `inicio`, `minutos`, `fuso` | a entrevista | `201`, `200`, `400`, `401`, `403`, `409`, `413`, `422` | quem tem sessão; sem ela, 401; origem estranha, 403 |
| `GET /v1/interviews` | `de`, `ate`, `incluirCanceladas`, `pagina`, `limite` | `dados`, `pagina`, `limite`, `quantidade`, `total`, `totalPaginas` | `200`, `400`, `401` | quem tem sessão; sem ela, 401 |
| `GET /v1/interviews/{id}` | `id` | a entrevista | `200`, `401`, `404` | a dona; outra conta recebe 404 |
| `GET /v1/applications/{id}/interviews` | `id` da candidatura | as entrevistas dela, canceladas incluídas | `200`, `401`, `404` | a dona da candidatura; outra conta recebe 404 |
| `PATCH /v1/interviews/{id}` | `titulo`, `inicio`, `minutos`, `fuso`, `atualizadaEm` | a entrevista | `200`, `400`, `401`, `403`, `404`, `409`, `413`, `422` | a dona; outra conta recebe 404 |
| `PATCH /v1/interviews/{id}/cancel` | `cancelada`, `atualizadaEm` | a entrevista | `200`, `400`, `401`, `403`, `404`, `409`, `413`, `422` | a dona; outra conta recebe 404 |

A entrevista tem `id`, `candidaturaId`, `titulo`, `inicio`, `minutos`, `fuso`, `cancelada` e `atualizadaEm`. `inicio`, `de`, `ate` e `atualizadaEm` são milissegundos Unix, um instante sem fuso; `fuso` diz em que fuso a pessoa marcou.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Entrevista | `interview(id uuid primary key default uuidv7(), account_id uuid not null references account on delete cascade, application_id uuid not null, idempotency_key text not null, title text not null, starts_at timestamptz not null, minutes integer not null check (minutes between 5 and 480), time_zone text not null, cancelled boolean not null default false, updated_at timestamptz not null, unique (account_id, idempotency_key), foreign key (application_id, account_id) references application (id, account_id) on delete cascade, request_hash bytea not null)`; índice `(account_id, starts_at, id) include (minutes, cancelled)`. `request_hash` guarda o resumo do pedido original de criação, e a repetição é comparada com ele, não com a entrevista como está agora | chave estrangeira só em `application_id` - a conta da entrevista e a da candidatura poderiam divergir, e só o código impediria |
| 2. Contrato da entrevista | os campos do portal (`id`, `candidaturaId`, `titulo`, `inicio`, `minutos`) com os mesmos nomes, mais `fuso` (nome IANA, como `America/Sao_Paulo`), `cancelada` e `atualizadaEm`; rotas em inglês, campos em português (AD-005, AD-006) | horário com deslocamento, como `2026-12-16T15:00:00-03:00` - o deslocamento não diz o fuso, então a #35 e o portal não saberiam em que fuso mostrar; data e hora do relógio com o instante recalculado - resposta Q8: vale o instante, e quem marcou antes de uma mudança na regra do fuso remarca |
| 3. Candidatura com conta | migração nova acrescenta `unique (id, account_id)` em `application` | conferir a dona só no código - uma consulta esquecida ligaria a entrevista à candidatura de outra conta |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Marcar e ver as entrevistas de uma candidatura (P1)

A pessoa marca uma entrevista e a encontra na candidatura.

**Acceptance Criteria**

1. WHEN a pessoa logada manda `POST /v1/interviews` com `candidaturaId`, `titulo`, `inicio`, `minutos`, `fuso` e `Idempotency-Key` THEN o sistema SHALL responder 201 com a entrevista, `cancelada` falsa, e ela SHALL aparecer em `GET /v1/interviews/{id}` e em `GET /v1/applications/{id}/interviews`
2. The `GET /v1/applications/{id}/interviews` SHALL devolver todas as entrevistas da candidatura, canceladas incluídas, em ordem de `inicio`, com o `id` como desempate
   - duas entrevistas marcadas fora de ordem → voltam em ordem de início; duas no mesmo horário → as duas, aceitas
3. IF a mesma conta repete a `Idempotency-Key` com os mesmos dados do pedido que a criou THEN o sistema SHALL responder 200 com a entrevista que já existe, no estado atual, sem criar outra; com outros dados, 409 `conflito`
   - dez pedidos iguais ao mesmo tempo → uma entrevista; a mesma chave em outra conta → cria normalmente; a mesma chave de uma candidatura (#6) → não conflita; repetir o pedido original depois de a entrevista ser remarcada ou cancelada → 200 com ela como está agora
4. IF `minutos` não é um inteiro de 5 a 480 THEN o sistema SHALL responder 422 `validacao_falhou` citando `minutos`, sem salvar nada
   - 5 e 480 → aceita; 4, 481, 30.5, "30" e ausente → recusa
5. IF `titulo` falta, fica vazio, passa de 200 caracteres ou tem caractere de controle, `fuso` não é um nome IANA conhecido, ou `inicio` não é um inteiro entre 2000-01-01 e dois anos depois de agora, THEN o sistema SHALL responder 422 com todos os campos errados em `campos`, sem salvar nada
   - `America/Sao_Paulo` e `UTC` → aceita; `america/sao_paulo`, `Local`, vazio e `-03:00` → recusa; data de ontem → aceita
6. IF `candidaturaId` é de outra conta, não existe ou é malformado THEN o sistema SHALL responder o mesmo 422 citando `candidaturaId`, sem salvar nada
7. IF a pessoa pede uma entrevista, ou as entrevistas de uma candidatura, de outra conta, que não existe ou com id malformado THEN o sistema SHALL responder o mesmo 404 `nao_encontrado`
8. IF o corpo não é JSON válido, ou a `Idempotency-Key` falta ou é inválida, THEN o sistema SHALL responder 400 `dados_invalidos`; IF o corpo passa de 128 KiB THEN 413 `pedido_grande`; nos dois casos, sem salvar nada
9. WHEN um pedido de entrevista termina, com sucesso ou com erro, THEN os logs SHALL não conter título, horário, fuso nem a `Idempotency-Key`

### S2: Ver as entrevistas de um período (P1)

A Agenda pede um dia, uma semana ou um mês e recebe só o que cabe nele.

**Acceptance Criteria**

10. WHEN a pessoa pede `GET /v1/interviews` com `de` e `ate` THEN o sistema SHALL devolver as entrevistas da conta que têm alguma parte no período, ou seja, que começam antes de `ate` e terminam depois de `de`, em ordem de `inicio` e `id`
    - das 23:30 às 00:30 → aparece no dia em que começa e no seguinte; termina exatamente em `de` → fica de fora; começa exatamente em `ate` → fica de fora; de 8 h que começou 7 h antes de `de` → aparece
11. The consulta por período SHALL deixar as canceladas de fora, a não ser com `incluirCanceladas=true`
12. The consulta por período SHALL paginar com `pagina` 1 e `limite` 100 por padrão, e devolver `quantidade`, `total` e `totalPaginas` depois dos filtros
    - nada no período → 200, `dados` vazio e `totalPaginas` 0
13. IF `de` ou `ate` falta ou não é inteiro, `ate` não é maior que `de`, o período passa de 366 dias, `pagina` não é inteiro de 1 a 1.000.000, `limite` não é inteiro de 1 a 100, ou `incluirCanceladas` não é `true` nem `false`, THEN o sistema SHALL responder 400 `dados_invalidos` com o campo em `campos`
    - `ate` igual a `de` → recusa; 366 dias → aceita; 367 → recusa
14. WHILE a conta tem 10.000 entrevistas num banco com outras contas, a consulta por período SHALL devolver no máximo 100 por página, e a página e a contagem SHALL usar índice, sem ler a tabela inteira
    - a consulta só procura no índice a partir de `de` menos 480 minutos, o maior `minutos` possível, então uma conta com 10.000 entrevistas no passado lê só as do período; o teste confere no `EXPLAIN (ANALYZE)` o tipo de leitura e quantas linhas foram lidas, e não só o nome do índice; o plano entra em `.specs/features/interviews/explain.md`, pronto para anexar à #33

### S3: Remarcar e cancelar (P1)

A pessoa muda o horário de uma entrevista, cancela e desfaz o cancelamento.

**Acceptance Criteria**

15. WHEN a pessoa manda `PATCH /v1/interviews/{id}` com `titulo`, `inicio`, `minutos`, `fuso` e a `atualizadaEm` atual THEN o sistema SHALL trocar os quatro e aumentar `atualizadaEm`, e a consulta seguinte SHALL mostrar o novo horário
    - remarcar para outro dia → sai da consulta do dia antigo e entra na do novo; os mesmos valores → 200 sem mudar `atualizadaEm`
16. The remarcar SHALL conferir os campos como o criar (4, 5), e IF `atualizadaEm` falta THEN 422 citando `atualizadaEm`; `candidaturaId` no corpo SHALL ser ignorado
17. IF a `atualizadaEm` do pedido não é a gravada THEN remarcar e cancelar SHALL responder 409 `conflito` sem mudar nada
    - dois pedidos iguais ao mesmo tempo → um muda, o outro recebe 409
18. WHEN a pessoa manda `PATCH /v1/interviews/{id}/cancel` com `cancelada` verdadeira e a `atualizadaEm` atual THEN a entrevista SHALL sair da consulta por período e continuar em `GET /v1/interviews/{id}` e na candidatura; com falsa, SHALL voltar, com o mesmo horário
    - o valor que já está lá → 200 sem mudar `atualizadaEm`; sem `cancelada` ou com outro tipo → 422 citando `cancelada`
19. IF a entrevista está cancelada THEN remarcar SHALL responder 409 `conflito` sem mudar nada
20. The marcar, remarcar e cancelar SHALL deixar a candidatura igual, com etapa, histórico, notas e `atualizadaEm`

### S4: Contrato e documentação (P1)

Quem for ligar o portal e o Google abre `/docs` e encontra as entrevistas.

**Acceptance Criteria**

21. The `backend/api/openapi.yaml` SHALL descrever as seis rotas, com cada status e exemplo de erro, e dizer que `inicio` é um instante em milissegundos e `fuso` um nome IANA; um teste SHALL falhar se uma rota ou resposta divergir dele
22. WHEN a rota de outra conta, sem sessão ou de outro site é chamada THEN as rotas novas SHALL responder 404, 401 e 403 como as de candidatura
23. The `backend/README.md` SHALL listar a pasta nova e dizer que entrevistas também exigem `Idempotency-Key` e `atualizadaEm`, e o `PRODUTO.md` e o `README.md` SHALL dizer que a API guarda entrevistas e que o portal ainda mostra exemplos
24. The rotas da #5 e da #6 SHALL continuar respondendo como antes, com os testes delas sem mudança no que conferem

## Out of scope

| Excluded | Why |
| --- | --- |
| Trocar as entrevistas de exemplo no portal | é a #37; lá o portal passa a mandar `fuso`, `Idempotency-Key` e `atualizadaEm` |
| Google Agenda e e-mail | a #33 exclui; publicar é a #35, e ler convites é a #39 |
| Apagar uma entrevista | resposta Q7: nada some; cancelar marca e dá para desfazer |
| Mudar a entrevista de candidatura | resposta Q6: cancela e marca na certa |
| Mudar a etapa da candidatura ao marcar | resposta Q6, e a #37 exclui |
| Entrevista que se repete, como toda segunda | ninguém pediu; a #39 trata séries ao importar do Google |
| Recalcular entrevistas futuras quando a regra de um fuso muda | resposta Q8: vale o instante gravado |
| Avisar quando duas entrevistas se sobrepõem | resposta Q3: horários sobrepostos são aceitos; avisar é do portal |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Fuso da entrevista | campo `fuso` obrigatório, nome IANA conhecido | resposta Q1 | y |
| Cancelar | marca `cancelada`, sai do período e dá para desfazer | resposta Q2 | y |
| Duração e data | 5 a 480 minutos; qualquer data passada, até dois anos à frente; sobreposição aceita | resposta Q3; o limite de 2000-01-01 só recusa número quebrado | y |
| O que entra num período | quem tem alguma parte dentro, até 366 dias, até 100 por página | resposta Q4 | y |
| Repetição e tela antiga | `Idempotency-Key` ao criar; `atualizadaEm` ao remarcar e cancelar | resposta Q5 | y |
| Regra do fuso muda depois de marcar | vale o instante gravado; a pessoa remarca | resposta Q8 | y |
| Candidatura da entrevista | qualquer uma da própria conta, inclusive arquivada ou recusada; não muda depois | resposta Q6 | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 como guardar o fuso: "Campo fuso obrigatório (Recomendado)" - criteria 1, 5 / door 2
- Q2 entrevista cancelada: "Fica marcada como cancelada (Recomendado)" - criteria 2, 11, 18, 19
- Q3 horários e durações: "5 min a 8 h, qualquer data (Recomendado)" - criteria 2, 4, 5
- Q4 o que entra na consulta por período: "As que tocam o período (Recomendado)" - criteria 10, 11, 12, 13
- Q5 duplicada e tela antiga: "Igual às candidaturas (Recomendado)" - criteria 3, 15, 16, 17, 18
- Q6 candidatura arquivada ou recusada, e troca: "Qualquer uma, sem trocar (Recomendado)" - criteria 6, 16, 20
- Q7 o que nunca pode acontecer: "Lista completa (Recomendado)" - criteria 3, 6, 7, 9, 17, 18, 20
- Q8 regra do fuso muda depois de marcar: "Vale o instante (Recomendado)" - criteria 1, 15 / door 2 / Out of scope

## Differences from the source

None - the request came with no screen to match

## Sources

- https://github.com/lucasmarujo/FastApply/issues/33 - binding - critérios de aceite
- `frontend/src/dominio/tipos.ts` (`Entrevista`) - binding - os campos que o portal já usa, que a #33 manda preservar
- https://github.com/lucasmarujo/FastApply/issues/35 e https://github.com/lucasmarujo/FastApply/issues/37 - non-binding - o que os cards seguintes vão ler
