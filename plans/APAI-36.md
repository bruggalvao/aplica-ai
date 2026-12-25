# Plan APAI-36 — API do Perfil e lista de cargos

Spec: `specs/003-perfil-e-conta.md` (P1 a P7, parte do servidor) · Tarefas: `plans/003-004-tarefas.md` · ADR: 0011 · Jira: APAI-36 · Branch: `feat/APAI-36-api-perfil` · Base: `origin/main` **depois da APAI-15** · Só API · `risk:high`

## Goal

A API guarda o que cada pessoa procura e entrega a lista pronta de cargos.

## Success criteria

- [ ] **P1:** a lista traz os cargos de `docs/notas/lista-de-cargos.md`, com área e nomes parecidos. O perfil aceita cargos da lista e cargos escritos à mão.
- [ ] **P2, P3, P4, P5:** salvar exige 1 cargo, 1 nível e 1 modalidade; cidade só com híbrido ou presencial. A resposta diz **tudo** que falta de uma vez.
- [ ] **P6:** o que uma pessoa salva só ela lê, em qualquer aparelho. Não existe rota para o perfil de outra, nem para o dono.
- [ ] **P7:** 1 ou 2 horários, em hora cheia. Quem nunca salvou recebe 08h e 18h.
- [ ] Repetir o mesmo pedido não muda nada além da data.
- [ ] `openapi.yaml` descreve as três rotas.

## Files to read first

- `backend/internal/application/` (modelo de pacote), `internal/request/`, `internal/problem/`, `internal/app/app.go`
- `backend/internal/database/migrations/`, `queries/`, `migration_test.go`, `databasetest/`
- `backend/api/openapi.yaml`, `backend/api/apitest/`
- `adrs/0011-lista-de-cargos-no-codigo.md`, `docs/notas/lista-de-cargos.md`

## Decisões

1. **Pacote novo `internal/profile`,** com `New(pool, login.Protect, log).Routes()`, como `application`.
2. **Lista em `internal/profile/roles.json`,** embutida no programa. Cada cargo: `id` (fixo, minúsculo, com hífen), `nome`, `area` (`desenvolvimento`, `dados`, `gestao`), `nomes` (em ordem, o primeiro em português). Sem tabela e sem tela.
3. **Um `id` nunca muda de sentido nem é reaproveitado.** Cargo que sair da lista continua no arquivo com `"aposentado": true`: não aparece em `GET /v1/roles`, mas o perfil que o tem continua válido.
4. **Migração `00008`:**

```sql
CREATE TABLE profile (
    account_id uuid PRIMARY KEY REFERENCES account ON DELETE CASCADE,
    roles text[] NOT NULL,
    custom_roles text[] NOT NULL,
    levels text[] NOT NULL CHECK (cardinality(levels) > 0 AND levels <@ ARRAY['junior', 'pleno', 'senior']),
    work_modes text[] NOT NULL CHECK (cardinality(work_modes) > 0 AND work_modes <@ ARRAY['remoto', 'hibrido', 'presencial']),
    accepts_abroad boolean NOT NULL,
    city text NOT NULL,
    search_hours smallint[] NOT NULL CHECK (cardinality(search_hours) BETWEEN 1 AND 2 AND 0 <= ALL (search_hours) AND 23 >= ALL (search_hours)),
    updated_at timestamptz NOT NULL,
    CHECK (cardinality(roles) + cardinality(custom_roles) BETWEEN 1 AND 10)
);
```

5. **`PUT` troca o perfil inteiro,** em um comando (`INSERT ... ON CONFLICT (account_id) DO UPDATE`). Dois aparelhos: vale o último. Toque duplo grava o mesmo valor.
6. **Cargo escrito à mão:** uma linha, espaços das pontas e repetidos removidos, 2 a 60 letras, com pelo menos uma letra ou número. Fica guardado como a pessoa escreveu.
7. **Repetido não entra.** Compara sem acento, maiúscula ou pontuação. Se for igual a um nome da lista, o erro diz qual: "Este cargo já está na lista: ML Engineer."
8. **"Aceito vaga de outros países"** é guardado como veio, mesmo sem "remoto". Só a busca decide quando usar.
9. **Horas em `America/Sao_Paulo`** (ADR 0005). Guardadas em ordem crescente.
10. **O log nunca mostra cargo, cidade ou horário.**

## Comportamento

| Pedido | Resposta |
|---|---|
| `GET /v1/roles` | 200 `{"cargos": [{"id", "nome", "area", "nomes"}]}` |
| `GET /v1/profile`, nunca salvou | 200 com listas vazias, `cidade: ""`, `aceita_exterior: false`, `horarios: [8, 18]`, `salvo_em: null` |
| `GET /v1/profile`, já salvou | 200 com o que foi salvo e `salvo_em` |
| `PUT /v1/profile` `{cargos, cargos_proprios, niveis, modalidades, aceita_exterior, cidade, horarios}` | 200 com o perfil salvo |
| Falta cargo, nível, modalidade ou cidade obrigatória | 422 `validacao_falhou`, um item por campo |
| Cargo da lista que não existe, valor fora das opções, repetido, longo demais, mais de 10, mais de 5 à mão | 422 no campo |
| Horário quebrado, fora de 0 a 23, repetido, nenhum ou três | 422 em `horarios` |
| Sem sessão ou bloqueada / outro site | 401 / 403 |

As respostas usam `Cache-Control: no-store`.

## Steps

Testes primeiro, com banco de verdade na porta 5433:

1. **Lista:** `id` único e no formato; toda área conhecida; nenhum nome repetido entre cargos depois de tirar acento, maiúscula e pontuação; nenhum cargo sem `nomes`, e "Diretor" sozinho não está entre eles; ML Engineer traz os nomes da spec.
2. **Ler e salvar:** padrão, ida e volta com acento e emoji, segunda gravação troca tudo.
3. **Regras:** cada linha da tabela acima, e um pedido com vários erros devolve todos.
4. **Isolamento:** duas contas e o dono; cada uma lê só o seu.
5. **Banco:** apagar a conta apaga o perfil; `Up`, `Down` e `Up` de novo; os `CHECK` recusam valor inválido gravado direto.
6. **Contrato:** as respostas batem com o `openapi.yaml`.

Rodar: `go vet ./...`, `golangci-lint run ./...`, `go test -race -cover ./...`, `go build ./...`, `govulncheck ./...`.

## Proibido

Porta 5432, Neon, dado real, segredo no commit, mexer no FastApply, enfraquecer teste.

## Ordem

APAI-15 → **APAI-36** → APAI-37 e APAI-38. Pode andar ao lado da APAI-16.

## Out of scope

Tela, próxima busca, qualquer pedido a site de vagas.

## Risk

**high:** banco novo com preferência pessoal.
@Security: isolamento entre contas, tamanho dos campos e log sem dado pessoal.
@Tester: o que falta aparece todo de uma vez; perfil igual em duas sessões da mesma conta.
@Documenter: `openapi.yaml` e como acrescentar um cargo à lista.
Desfazer: reverter o PR e rodar o `Down`. Apaga os perfis salvos.
