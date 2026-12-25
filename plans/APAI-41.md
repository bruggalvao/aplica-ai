# Plan APAI-41 — API: candidatura com cópia da vaga

Spec: `specs/004-vagas-e-triagem.md` (V7, V9, V10, parte do servidor) · Tarefas: `plans/003-004-tarefas.md` · ADR: 0012 · Jira: APAI-41 · Branch: `feat/APAI-41-api-candidatura-da-vaga` · Base: `origin/main` depois da APAI-38 · Só API · `risk:high`

## Goal

"Me candidatei" cria uma candidatura com a cópia da vaga, de qualquer fonte, e "Virou entrevista" muda o grupo.

## Success criteria

- [ ] **V10:** a candidatura guarda cargo, empresa, fonte, link, descrição, nível, modalidade, cidade e salário. Se a vaga mudar ou sair do banco, a candidatura continua igual.
- [ ] **V7:** marcar tira a vaga dos filtros de Vagas; corrigir a devolve, com favorita e nota.
- [ ] **V7:** os dois grupos vêm de `GET /v1/applications?etapa=enviada` e `?etapa=entrevista`.
- [ ] **V9:** ninguém marca nem lê candidatura de outra pessoa.
- [ ] Toque duplo cria uma candidatura só.
- [ ] Os testes atuais de `/v1/applications` e `/v1/interviews` continuam passando sem mudança.

## Files to read first

- `backend/internal/application/`, `backend/internal/job/`, `backend/internal/database/queries/application.sql` e `explain_test.go`
- `backend/internal/database/migrations/00002_application.sql`, `00003_interview.sql`, `backend/api/openapi.yaml`

## Decisões

1. **Migração `00010`:**
   - tira o `CHECK` de `application.platform`;
   - põe `entrevista` entre as etapas aceitas;
   - acrescenta `job_id uuid REFERENCES job ON DELETE SET NULL`, `UNIQUE (account_id, job_id)` e as colunas da cópia: `job_url`, `job_description`, `job_level`, `job_work_mode`, `job_city`, `job_abroad`, `job_salary`, todas aceitando vazio;
   - o `Down` repõe os `CHECK` com `NOT VALID`, para não apagar nem travar em linha que já existe.
2. **Rota no pacote `job`,** `PUT /v1/jobs/{id}/application`. Uma transação: trava a linha de `account_job` da pessoa com `FOR UPDATE` → copia a vaga com `INSERT ... SELECT` e `ON CONFLICT (account_id, job_id) DO NOTHING` → grava a primeira etapa, `enviada` → limpa o descarte. A chave de envio é `vaga:<id>`.
3. **Vaga descartada em outro aparelho** ainda aceita "Me candidatei": a palavra mais recente da pessoa vale.
4. **Descartar uma vaga com candidatura** responde 409, "Esta vaga já está em Candidaturas."
5. **Corrigir** é `DELETE /v1/jobs/{id}/application`: apaga a candidatura e as etapas dela. Sem candidatura, 204 também.
6. **Os quatro filtros de `/v1/jobs`** passam a esconder vaga com candidatura. `GET /v1/jobs/{id}` devolve `candidatura`: `{id, etapa}` ou `null`.
7. **"Virou entrevista" não ganha rota:** é `PATCH /v1/applications/{id}/stage` com `entrevista`. Desfazer é a rota que já existe para a última etapa.
8. **`GET /v1/applications`** ganha `vaga` em cada item: `{id, url, modalidade, cidade, exterior, nivel, salario, nota}`, ou `null` se foi criada à mão. A descrição só vem em `GET /v1/applications/{id}`.
9. **O `POST /v1/applications` não muda:** continua com as 5 plataformas. O portal não o usa. Só a candidatura que vem de uma vaga aceita qualquer fonte.
10. As duas rotas novas respondem 204.

## Steps

Testes primeiro, com banco de verdade na porta 5433:

1. Marcar: cópia completa, com campos vazios, com fonte nova ("Workable").
2. Mudar e apagar a vaga depois: a candidatura não muda.
3. Marcar duas vezes, e as duas ao mesmo tempo com `-race`: uma candidatura, uma etapa.
4. Corrigir: some a candidatura, a vaga volta com favorita e nota; repetir não falha.
5. Entrevista: muda de grupo, desfaz, totais dos dois grupos.
6. Descartada, 409 ao descartar com candidatura.
7. Duas pessoas com a mesma vaga: cada uma com a sua candidatura; id de outra responde 404.
8. Migração com linhas antigas: `Up`, `Down`, `Up`, sem perder nada.
9. Excluir a conta apaga as candidaturas novas também.

Rodar as mesmas verificações da APAI-36.

## Proibido

Porta 5432, Neon, mudar ou apagar teste atual para fazer passar, mexer no FastApply.

## Ordem

APAI-38 → **APAI-41** → APAI-43 e APAI-44. Pode andar ao lado da APAI-40.

## Out of scope

Telas, agenda de entrevistas, anotações, etapas "triagem" a "recusada" (ficam na API, sem uso na v1).

## Risk

**high:** muda tabela que já existe e tem rota que apaga candidatura.
@Security: isolamento nas rotas novas e texto copiado de fora.
@Tester: vaga apagada depois da candidatura; dois aparelhos marcando coisas diferentes.
@Reviewer: nenhum teste antigo alterado.
Desfazer: reverter o PR e rodar o `Down`. As cópias guardadas se perdem; as candidaturas ficam.
