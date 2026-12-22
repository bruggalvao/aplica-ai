# Salvar e listar candidaturas (#6)

**Approved**: 2026-12-14 - user: "aprovo"
**Settled mid-build:** none
**Review:** sent at 9393042
**Fix pass:** done - `explain.md` agora diz quando a contagem lê a tabela inteira (14); nenhum código mudou
**Break the plan:** round 1 - critical: 0 - nada a mudar. High: 2, os dois aceitos - aba desatualizada fazia o Desfazer apagar uma mudança antiga, e notas novas eram trocadas por texto velho: mudar etapa e notas passa a exigir a `atualizadaEm` que a pessoa está vendo (15, 16, 19, door 5). De fora da lista dele: `POST` com `etapa` inválida era aceito em silêncio, agora é recusado (5)

## Problem

A pessoa já entra no FastApply com o Discord, mas o portal mostra as mesmas candidaturas de exemplo para todo mundo. O que ela cadastra ou move some ao recarregar a página. A evidência é a #16: "O portal inteiro roda com dados de exemplo [...] e não faz nenhuma chamada de rede". O robô também não tem onde registrar o que enviou.

Com esta entrega, a API guarda as candidaturas de cada pessoa, com o histórico de etapas, e devolve a lista filtrada e em páginas. Ligar o portal a ela é a #16.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Uma conta ver ou mudar candidatura de outra | Toda consulta filtra pela conta da sessão dentro do SQL; nenhum pedido recebe o id do dono | 6, 7 |
| O mesmo envio virar duas candidaturas, mesmo com dois pedidos ao mesmo tempo | `Idempotency-Key` obrigatória e única por conta no banco (door 2) | 3, 4 |
| Um pedido recusado salvar algo pela metade | A conferência acontece antes de gravar; candidatura e histórico são gravados na mesma transação | 5, 8 |
| A etapa atual discordar do histórico | A etapa não tem coluna própria: é a última linha do histórico (door 1) | 15, 16 |
| O Desfazer apagar a mudança errada, por clique duplo ou outra aba | Desfazer diz qual mudança quer remover, e a API só remove se ela ainda for a última; mudar etapa a partir de uma tela desatualizada é recusado, então ninguém desfaz uma mudança que não fez (door 5); a linha da candidatura fica travada durante a mudança | 16, 17, 18 |
| Candidatura sumir | Não existe rota de apagar; arquivar só marca, e dá para desmarcar | 20 |
| Notas novas serem trocadas por um texto velho de outra aba ou aparelho | Gravar notas exige a `atualizadaEm` que a pessoa está vendo, e a API recusa se já mudou (door 5) | 19 |
| Empresa, cargo ou notas nos logs | O log guarda o modelo da rota, sem endereço nem corpo; a falha do banco registra só a mensagem, sem os valores | 9 |

## External behavior

None - nenhum serviço de fora é chamado. O PostgreSQL é nosso e é exercitado de verdade nos testes.

## Shape

Reaproveita a sessão, a proteção contra outros sites, o formato de erro, as migrações e o teste de contrato que a #5 deixou prontos. As regras que mudam o resultado ficam em `internal/application` e no SQL dele, testadas com `go test` contra um PostgreSQL de verdade.

1. Pedido com cookie -> `internal/auth` (exists) - acha a sessão, responde 401 sem ela, confere a origem nas rotas que gravam e entrega o id da conta
2. `internal/application` (new) - confere os dados e responde com o campo errado antes de gravar
3. `internal/application` (new) - grava, filtra, ordena e pagina no PostgreSQL, sempre pela conta, persiste `application` e `application_stage` (door 1, door 2)
4. out: a candidatura completa, a página da lista, ou um erro RFC 9457 com a lista `campos` (door 3)

```mermaid
sequenceDiagram
    participant P as Portal
    participant A as internal/auth
    participant C as internal/application
    participant B as PostgreSQL
    P->>A: 1. POST /v1/applications + Idempotency-Key + cookie
    A->>C: conta da sessão
    C->>C: 2. confere os campos
    C->>B: 3. grava candidatura e primeira etapa, numa transação
    B-->>C: criada, ou a que já existia com a mesma chave
    C-->>P: 4. 201 criada, 200 repetida, ou erro com o campo
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `candidatura` passa a existir na API. `aderencia` pode ser vazia; no portal ela ainda é sempre número, e quem lê é `frontend/src/dominio/funil.ts`. O ajuste é da #16 |
| stored data | nothing to migrate - as tabelas nascem aqui; a migração só acrescenta, e roda sozinha quando a API publicada subir |
| readers | nenhum hoje; o portal passa a ler na #16 |
| shared code | `auth.Auth` ganha uma forma de proteger rotas de outros pacotes; as rotas de hoje não mudam - callers (`grep -rn "auth.New"`): `backend/internal/app/app.go`, `backend/internal/auth/harness_test.go` (criterion 24) |
| shared code | `problem.Write` continua igual, e o erro ganha `campos` só quando há campo errado - callers (`grep -rn "problem.Write"`): `backend/internal/auth/access.go`, `backend/internal/auth/attempts.go`, `backend/internal/auth/session.go`, `backend/internal/app/app.go` (criterion 24) |
| shared code | `app.Routes` junta as rotas novas - callers (`grep -rn "app.Routes"`): `backend/cmd/api/main.go`, `backend/internal/app/app_test.go` (criterion 24) |

```mermaid
erDiagram
    ACCOUNT ||--o{ APPLICATION : "envia"
    APPLICATION ||--|{ APPLICATION_STAGE : "passa por"
```

New: `application` e `application_stage`, e a relação das duas com `account`. One-way constraints: `application.(account_id, idempotency_key)` unique (door 2), `application_stage.(application_id, position)` primary key (door 1).

```mermaid
stateDiagram-v2
    [*] --> Enviada : criar
    Enviada --> OutraEtapa : mudar etapa
    OutraEtapa --> OutraEtapa : mudar etapa
    OutraEtapa --> EtapaAnterior : desfazer a última mudança
    EtapaAnterior --> OutraEtapa : mudar etapa
```

Qualquer etapa pode ir para qualquer outra, como no portal. Arquivar é uma marca separada, que não muda a etapa.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /v1/applications` | `busca`, `etapa`, `plataforma`, `incluirArquivadas`, `pagina`, `limite` | `dados`, `pagina`, `limite`, `quantidade`, `total`, `totalPaginas` | `200`, `400`, `401` | quem tem sessão; sem ela, 401 |
| `POST /v1/applications` | cabeçalho `Idempotency-Key`; `empresa`, `cargo`, `plataforma` | a candidatura | `201`, `200`, `400`, `401`, `403`, `409`, `413`, `422` | quem tem sessão; sem ela, 401; origem estranha, 403 |
| `GET /v1/applications/{id}` | `id` | a candidatura | `200`, `401`, `404` | a dona; outra conta recebe 404 |
| `PATCH /v1/applications/{id}/stage` | `etapa`, `atualizadaEm` | a candidatura | `200`, `400`, `401`, `403`, `404`, `409`, `413`, `422` | a dona; outra conta recebe 404 |
| `DELETE /v1/applications/{id}/stages/{em}` | `id`, `em` da mudança a desfazer | a candidatura | `200`, `401`, `403`, `404`, `409` | a dona; outra conta recebe 404 |
| `PATCH /v1/applications/{id}/notes` | `notas`, `atualizadaEm` | a candidatura | `200`, `400`, `401`, `403`, `404`, `409`, `413`, `422` | a dona; outra conta recebe 404 |
| `PATCH /v1/applications/{id}/archive` | `arquivada` | a candidatura | `200`, `400`, `401`, `403`, `404`, `413`, `422` | a dona; outra conta recebe 404 |

A candidatura tem os 14 campos do contrato da #4, com os mesmos nomes. `em`, `enviadaEm` e `atualizadaEm` são milissegundos Unix.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Candidatura e histórico | `application(id uuid primary key default uuidv7(), account_id uuid not null references account on delete cascade, idempotency_key text not null, company text not null, role text not null, platform text not null, notes text not null default '', archived boolean not null default false, search_text text not null, sent_at timestamptz not null, updated_at timestamptz not null)`; `application_stage(application_id uuid not null references application on delete cascade, position integer not null, stage text not null, entered_at timestamptz not null, primary key (application_id, position))`; `platform` e `stage` com `check` dos valores do contrato | coluna `stage` em `application` além do histórico - duas fontes que podem discordar, o item 4 do que nunca pode acontecer |
| 2. Envio repetido | cabeçalho `Idempotency-Key`, de 1 a 200 caracteres visíveis, guardado para sempre e único por conta: `unique (account_id, idempotency_key)` | empresa + cargo + plataforma iguais - impediria duas vagas de mesmo nome na mesma empresa |
| 3. Erro com campo | o erro RFC 9457 ganha `campos: [{"campo": "empresa", "mensagem": "..."}]` e os códigos `dados_invalidos` (400), `conflito` (409), `pedido_grande` (413) e `validacao_falhou` (422) | `{"erro": {...}}` do contrato da #4 - não diz o campo e difere do que a API já responde |
| 4. Contrato | as rotas entram em `backend/api/openapi.yaml`, e `backend/docs/contrato-candidaturas/` vira um `README.md` que aponta para ele | manter os dois - nenhum teste avisaria quando a pasta ficasse para trás |
| 5. Tela desatualizada | mudar etapa e notas recebe no corpo a `atualizadaEm` da candidatura que a pessoa está vendo, em milissegundos; se for diferente da gravada, 409 `conflito`. Cada gravação aumenta `atualizadaEm` em pelo menos 1 ms | vale o último que gravar - perde notas sem aviso e sem cópia; `ETag` e `If-Match` - o portal já recebe `atualizadaEm` em cada item da lista, e a lista não traz um `ETag` por item |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Criar e ver uma candidatura (P1)

A pessoa logada cria uma candidatura, vê a mesma na lista e abre só ela.

**Acceptance Criteria**

1. WHEN a pessoa logada manda `POST /v1/applications` com `empresa`, `cargo`, `plataforma` e `Idempotency-Key` THEN o sistema SHALL responder 201 com a candidatura completa, e ela SHALL aparecer em `GET /v1/applications` e em `GET /v1/applications/{id}`
   - `etapa` `enviada`, `historico` só com `enviada`, `aderencia` e `salario` nulos, `palavras` vazia, `peloRobo` e `arquivada` falsos, `notas` vazia, e `enviadaEm` igual a `atualizadaEm` e ao `em` da primeira etapa
2. The sistema SHALL tirar os espaços das pontas de `empresa` e `cargo` antes de conferir e gravar
3. IF a mesma conta repete a `Idempotency-Key` com os mesmos dados THEN o sistema SHALL responder 200 com a candidatura que já existe, no estado atual, sem criar outra
   - dez pedidos iguais ao mesmo tempo → uma candidatura e uma etapa; a mesma chave em outra conta → cria normalmente
4. IF a mesma conta repete a `Idempotency-Key` com `empresa`, `cargo` ou `plataforma` diferente THEN o sistema SHALL responder 409 `conflito`, sem criar nem mudar nada
5. IF `empresa` ou `cargo` falta, fica vazio ou passa de 200 caracteres, ou `plataforma` não é do contrato, THEN o sistema SHALL responder 422 `validacao_falhou` com todos os campos errados em `campos`, sem salvar nada
   - 200 caracteres com acento → aceita; 201 → recusa; só espaços → recusa; caractere de controle → recusa; `empresa` com número no lugar do texto → recusa citando `empresa`; `etapa` no pedido com qualquer valor que não seja `enviada` → recusa citando `etapa`
6. The sistema SHALL listar só as candidaturas da conta da sessão
7. IF a pessoa pede ou tenta mudar uma candidatura de outra conta, um id que não existe ou um id malformado THEN o sistema SHALL responder o mesmo 404 `nao_encontrado`, e a candidatura da outra conta continua igual
8. IF o corpo não é JSON válido, ou a `Idempotency-Key` falta ou é inválida, THEN o sistema SHALL responder 400 `dados_invalidos`; IF o corpo passa de 128 KiB THEN 413 `pedido_grande`; nos dois casos, sem salvar nada
   - os outros campos que a API gera, ou um id de dono no corpo, são ignorados
9. WHEN um pedido de candidatura termina, com sucesso ou com erro, THEN os logs SHALL não conter empresa, cargo, notas, texto buscado nem a `Idempotency-Key`

### S2: Encontrar candidaturas (P1)

A pessoa filtra e passa as páginas, com o mesmo resultado que o portal dá hoje.

**Acceptance Criteria**

10. WHEN a pessoa lista com `busca`, `etapa` ou `plataforma` THEN o sistema SHALL devolver só as que atendem a todos os filtros; `busca` procura um trecho em empresa e cargo, sem diferenciar maiúsculas e acentos
    - `sao` acha `São Paulo Tech`; `%` e `_` são texto comum; o trecho pode juntar o fim da empresa e o começo do cargo, como no portal
11. The sistema SHALL ordenar da enviada mais nova para a mais antiga, com o `id` como desempate, e SHALL deixar as arquivadas de fora, a não ser com `incluirArquivadas=true`
12. The sistema SHALL paginar com `pagina` 1 e `limite` 20 por padrão, e devolver `quantidade`, `total` e `totalPaginas` depois dos filtros
    - lista vazia → 200, `dados` vazio e `totalPaginas` 0; página depois da última → 200 e `dados` vazio, com o `total` certo
13. IF `pagina` não é um inteiro a partir de 1, `limite` não é um inteiro de 1 a 100, ou `etapa`, `plataforma` ou `incluirArquivadas` tem valor que não existe, THEN o sistema SHALL responder 400 `dados_invalidos` com o campo em `campos`
    - `limite=100` → aceita; `limite=101` → recusa; `pagina` maior que 1.000.000 → recusa
14. WHILE a conta tem 10.000 candidaturas num banco com outras contas, a lista SHALL devolver no máximo 100 por página, e a página e a contagem SHALL usar índice, sem ler a tabela inteira
    - o teste confere o `EXPLAIN`; o plano da consulta entra em `.specs/features/applications/explain.md`, pronto para anexar à #6

### S3: Mudar de etapa e desfazer (P1)

A pessoa move a candidatura, vê a mudança no histórico e desfaz um engano.

**Acceptance Criteria**

15. WHEN a pessoa manda `PATCH /v1/applications/{id}/stage` com outra etapa e a `atualizadaEm` atual THEN o sistema SHALL acrescentar a etapa com a data ao fim do `historico`, sem mexer no que já estava lá, e atualizar `etapa` e `atualizadaEm`
    - Triagem para Técnica → `historico` termina em `triagem`, `tecnica`; a data é sempre maior que a da etapa anterior
16. IF a `atualizadaEm` do pedido não é a gravada THEN o sistema SHALL responder 409 `conflito` sem mudar nada; IF a etapa pedida já é a atual THEN 200 sem mudar nada; IF a etapa não existe, ou a `atualizadaEm` falta, THEN 422 `validacao_falhou` citando o campo
    - dois pedidos iguais ao mesmo tempo → uma mudança só no histórico, e o outro recebe 409; aba que ainda mostra Triagem pede Técnica depois de outra aba já ter movido → 409
17. WHEN a pessoa manda `DELETE /v1/applications/{id}/stages/{em}` com a última mudança THEN o sistema SHALL remover só ela, voltar à etapa anterior e atualizar `atualizadaEm`
18. IF a mudança pedida não é mais a última, ou é a primeira etapa, THEN o sistema SHALL responder 409 `conflito` sem remover nada; IF ela não existe THEN 404 `nao_encontrado`
    - clique duplo no Desfazer → o primeiro remove, o segundo recebe 404, e a etapa anterior continua no histórico

### S4: Anotar e arquivar (P1)

A pessoa guarda notas e tira da lista o que não quer mais ver.

**Acceptance Criteria**

19. WHEN a pessoa manda `PATCH /v1/applications/{id}/notes` com a `atualizadaEm` atual THEN o sistema SHALL trocar as notas e atualizar `atualizadaEm`; IF a `atualizadaEm` não é a gravada THEN 409 `conflito`, e as notas gravadas continuam iguais
    - notas escritas no celular e depois no computador com a tela antiga → 409, e o texto do celular fica; sem `atualizadaEm` → 422 citando o campo
    - texto vazio → limpa; 10.000 caracteres → aceita; 10.001 → 422 citando `notas`; quebra de linha → aceita
20. WHEN a pessoa manda `PATCH /v1/applications/{id}/archive` com `arquivada` verdadeira THEN a candidatura SHALL sair da lista padrão e continuar em `GET /v1/applications/{id}` e em `incluirArquivadas=true`; com falsa, SHALL voltar à lista, com etapa, notas e histórico iguais
    - sem `arquivada`, ou com outro tipo → 422 citando `arquivada`; o valor que já está lá → 200 sem mudar `atualizadaEm`

### S5: Um contrato só (P1)

Quem for ligar o portal abre `/docs` e encontra tudo num lugar.

**Acceptance Criteria**

21. The `backend/api/openapi.yaml` SHALL descrever as sete rotas, com cada status e exemplo de erro; um teste SHALL falhar se uma rota ou resposta divergir dele
22. The `backend/docs/contrato-candidaturas/` SHALL ter só um `README.md`, que aponta para o contrato e lista o que mudou em relação à #4 e por quê
23. The `PRODUTO.md`, o `README.md` e o `backend/README.md` SHALL dizer que a API já guarda candidaturas e que o portal ainda mostra exemplos
24. The rotas da #5 SHALL continuar respondendo como antes, com os testes delas sem mudança no que conferem

## Out of scope

| Excluded | Why |
| --- | --- |
| Trocar os dados de exemplo no portal | é a #16; lá o portal também passa a aceitar `aderencia` vazia, a mandar a `Idempotency-Key` e a `atualizadaEm`, a esperar uma gravação terminar antes da próxima, e a tratar o 409 sem perder o texto digitado |
| Ligar o robô, com `peloRobo`, `aderencia`, `salario` e `palavras` preenchidos | a #6 exclui; a credencial do robô está na #13. Os campos já saem na resposta, e as colunas entram quando houver quem grave |
| Números da tela Análises | a #6 exclui |
| Corrigir empresa, cargo ou plataforma depois de criar | o contrato da #4 não tem; pede card próprio |
| Apagar uma candidatura | o contrato da #4 só arquiva; apagar a conta está previsto na #13 e já leva as candidaturas junto |
| Vaga, URL da vaga e aviso de possível repetida | a #13 descreve `vaga` como outra entidade |
| Limite de pedidos por pessoa, identificador de pedido e recuperação de `panic` | os dois últimos são da #18; o primeiro não tem card |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Nome das rotas | inglês: `/v1/applications` | "padronize em ingles", na #5 | y |
| Formato de erro | RFC 9457, com `campos` | "Manter a RFC 9457", na #5; o card pede "diz o campo errado" | y |
| Como reconhecer o envio repetido | `Idempotency-Key` | já é o combinado proposto na #13 para o robô; confirmado na aprovação | y |
| Plataformas aceitas | só as cinco do contrato: LinkedIn, Gupy, Ashby, Greenhouse e Lever | é o que o contrato e o portal têm hoje; confirmado na aprovação | y |
| Mudança a partir de uma tela desatualizada | recusa com 409, e a pessoa recarrega | o contrato da #4 deixou a condição do `409 CONFLITO` para o Backend definir; sem isso, notas se perdem sem aviso; confirmado na aprovação | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 nomes dos campos: "Iguais ao contrato (Recomendado)" - criteria 1, 12 / AD-006
- Q2 Desfazer: "Some o engano (Recomendado)" - criteria 17, 18
- Q3 aderência de quem cadastra à mão: "Vazio, sem nota (Recomendado)" - criteria 1
- Q4 onde fica o contrato: "Só no Swagger (Recomendado)" - criteria 21, 22 / AD-007
- Q5 o que nunca pode acontecer: "Lista completa (Recomendado)" - criteria 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 18, 20
- Q6 aprovação "com essas três escolhas" (tela desatualizada recusada, `Idempotency-Key`, só as cinco plataformas): "aprovo" - criteria 3, 4, 5, 13, 16, 19

## Differences from the source

None - the request came with no screen to match

## Sources

- https://github.com/lucasmarujo/FastApply/issues/6 - binding - critérios de aceite
- `backend/docs/contrato-candidaturas/` (#4) - binding - campos, filtros, paginação e rotas, com as mudanças aprovadas nas respostas acima
- https://github.com/lucasmarujo/FastApply/issues/13 - non-binding - user: "vai ser só discord, foi um alinhamento que fizemos e esquecemos de registrar" - a proposta inteira ainda não foi aprovada; dela vem a `Idempotency-Key`
