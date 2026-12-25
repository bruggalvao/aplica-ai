# Plan APAI-38 — API de vagas e marcas

Spec: `specs/004-vagas-e-triagem.md` (V1, V2, V3, V8, V9, parte do servidor) · Tarefas: `plans/003-004-tarefas.md` · ADR: 0012 · Jira: APAI-38 · Branch: `feat/APAI-38-api-vagas` · Base: `origin/main` depois da APAI-36 · Só API · `risk:high`

## Goal

Cada pessoa lista, abre, favorita, descarta e dá nota às vagas que chegaram para ela, e só ela vê isso.

## Success criteria

- [ ] **V1:** os quatro filtros funcionam, mais novas primeiro, com nível, cidade e modalidade vazios quando a fonte não informou.
- [ ] **V2:** abrir devolve a descrição inteira.
- [ ] **V3:** descartada some de todos os filtros e volta igual ao desfazer.
- [ ] **V8:** nota de 1 a 10, que se troca e se limpa.
- [ ] **V9:** vaga que não chegou para a pessoa responde 404, igual a uma que não existe. Marca de uma nunca aparece para outra, nem para o dono.
- [ ] Repetir qualquer marca não duplica nem falha.
- [ ] Nenhuma rota cria vaga.

## Files to read first

- `backend/internal/application/` e `internal/profile/` (modelo), `internal/request/query.go`, `internal/app/app.go`
- `backend/internal/database/queries/explain_test.go`, `migration_test.go`
- `adrs/0012-vaga-unica-entregue-por-pessoa.md`, `backend/api/openapi.yaml`

## Decisões

1. **Pacote novo `internal/job`.** Migração `00009`:

```sql
CREATE TABLE job (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    external_id text NOT NULL UNIQUE,
    source text NOT NULL,
    title text NOT NULL,
    company text NOT NULL,
    url text NOT NULL CHECK (url ~* '^https?://'),
    description text NOT NULL DEFAULT '',
    level text CHECK (level IN ('junior', 'pleno', 'senior')),
    work_mode text CHECK (work_mode IN ('remoto', 'hibrido', 'presencial')),
    city text,
    abroad boolean NOT NULL DEFAULT false,
    salary text,
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE account_job (
    account_id uuid NOT NULL REFERENCES account ON DELETE CASCADE,
    job_id uuid NOT NULL REFERENCES job ON DELETE CASCADE,
    found_at timestamptz NOT NULL DEFAULT now(),
    seen_at timestamptz,
    favorite boolean NOT NULL DEFAULT false,
    discarded_at timestamptz,
    rating smallint CHECK (rating BETWEEN 1 AND 10),
    PRIMARY KEY (account_id, job_id)
);
CREATE INDEX account_job_newest_first ON account_job (account_id, found_at DESC, job_id DESC) WHERE discarded_at IS NULL;
CREATE INDEX account_job_by_job ON account_job (job_id);
```

2. **`source`** é o nome que aparece na tela ("LinkedIn", "Gupy"). Qualquer texto: site novo não pede migração.
3. **"Nova" = `seen_at` vazio.** Ler a vaga não muda nada: quem marca é `PUT .../seen`. Assim o navegador pode repetir a leitura sem efeito.
4. **A lista continua de onde parou, não por número de página:** `depois=<id da última vaga>`. Com página numerada, abrir vagas em "Novas" encolheria a lista e a página seguinte pularia vagas.
5. **Toda marca é um valor final** ("favorita: sim"), nunca "inverter". Repetir dá no mesmo, e a última vale.
6. **Cada marca é um `UPDATE account_job ... WHERE account_id = @conta AND job_id = @id`.** Zero linhas: 404. A condição da conta fica na mesma linha do comando.
7. **Descartar mantém favorita e nota,** para "Desfazer" voltar igual. A vaga descartada ainda abre por id, para desfazer de outro aparelho.
8. **Descrição** sai inteira, só ao abrir a vaga. A lista não a traz. Sempre JSON, sem montar página.

## Comportamento

| Pedido | Resposta |
|---|---|
| `GET /v1/jobs?filtro=novas&limite=20&depois=<id>` | 200 `{itens, total, tem_mais}`. `limite` de 1 a 50, padrão 20 |
| Item da lista | `id, cargo, empresa, fonte, modalidade, cidade, exterior, nivel, url, nova, favorita, nota, encontrada_em`. Vazio vem como `null` |
| `filtro` ausente / desconhecido | `todas` / 422 |
| `depois` malformado ou de vaga que não é da pessoa | 422 no campo |
| `GET /v1/jobs/{id}` | 200 com o item, `descricao`, `salario`, `publicada_em` e `descartada` |
| `PUT .../seen`, `PUT` ou `DELETE .../favorite`, `PUT` ou `DELETE .../discard`, `DELETE .../rating` | 204 |
| `PUT .../rating` `{"nota": 8}` | 204. Fora de 1 a 10, texto ou decimal: 422 |
| Id malformado, desconhecido ou de vaga de outra pessoa | O mesmo 404, "Esta vaga não existe." |
| Sem sessão / outro site | 401 / 403 |

## Steps

Testes primeiro, com vagas gravadas direto no banco de teste (porta 5433) por um auxiliar que só existe nos testes:

1. Filtros, ordem, total e campos vazios.
2. `depois`: percorrer tudo enquanto marca vagas como vistas e descartadas, sem pular nem repetir. Datas iguais também.
3. Cada marca: fazer, repetir, desfazer; descartar e desfazer com favorita e nota.
4. **Isolamento:** a mesma vaga com duas pessoas e marcas diferentes; vaga só de uma; o dono. Todas as rotas.
5. Descrição de 100 mil letras, com acento e com `<script>`: chega igual, como texto.
6. Banco: link que não é `http` recusado; apagar a conta apaga só as linhas dela e mantém a vaga; `Up`, `Down`, `Up`.
7. A lista usa o índice com muitas vagas, como em `explain_test.go`.
8. Acrescentar `account_job` ao teste de excluir conta, se a APAI-39 já estiver na `main`. Se não, a APAI-39 acrescenta.

Rodar as mesmas verificações da APAI-36.

## Proibido

Porta 5432, Neon, rota ou comando que crie vaga fora dos testes, enfraquecer teste, mexer no FastApply.

## Ordem

APAI-36 → **APAI-38** → APAI-40 e APAI-41. Libera também o começo da busca.

## Out of scope

Busca, retenção de 30 dias, candidatura (APAI-41), pesquisar na lista, telas.

## Risk

**high:** banco novo e isolamento entre pessoas.
@Security: cada rota com a conta de outra pessoa; o mesmo 404 em todos os casos; link e texto vindos de fora.
@Tester: percorrer a lista mudando marcas no meio.
@Documenter: `openapi.yaml` e o que quer dizer "nova".
Desfazer: reverter o PR e rodar o `Down`.
