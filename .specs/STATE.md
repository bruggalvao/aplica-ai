# Project state

## Decisions

| ID | Decision | Rationale | Status | Date |
| --- | --- | --- | --- | --- |
| AD-001 | A conta do FastApply entra só pelo Discord, e só quem é membro do servidor da Acelera Dev | alinhamento do time que não estava registrado; contraria a proposta de e-mail e senha da #13 | active | 2026-12-14 |
| AD-002 | PostgreSQL com pgx e sqlc, sem ORM, e migrações no repositório | proposta da #13, confirmada pelo usuário; vale para a #6 e para a fila do robô | active | 2026-12-14 |
| AD-003 | Erro da API é RFC 9457 (`application/problem+json`) com `codigo` estável em português | formato padrão, proposto na #13; o PR #23 propunha outro | active | 2026-12-14 |
| AD-005 | Código novo e rotas em inglês, incluindo tabelas e colunas. Campos do JSON, variáveis de ambiente e mensagens para pessoas seguem em português | pedido do usuário, primeiro sobre o código e depois sobre as rotas; `/v1/candidaturas`, do contrato da #4, vira `/v1/applications` na #6 | active | 2026-12-14 |
| AD-006 | Os campos do JSON de candidaturas seguem os nomes do contrato da #4 (`enviadaEm`), com datas em milissegundos Unix; conta e sessões continuam com `criada_em` | pergunta: como devem ser os nomes dos campos; resposta: "Iguais ao contrato (Recomendado)", porque o portal já usa esses nomes | active | 2026-12-14 |
| AD-007 | O contrato da API mora só em `backend/api/openapi.yaml`, conferido por teste. Documento à parte só aponta para ele | pergunta: onde fica o contrato depois da #6; resposta: "Só no Swagger (Recomendado)" | active | 2026-12-14 |
| AD-008 | O ambiente de desenvolvimento sobe pelo `compose.yaml` da raiz, com `docker compose up --watch`. Dentro do container, o Discord de mentira escuta em `0.0.0.0` só com `API_EM_CONTAINER=true`, e as portas abrem só em `127.0.0.1` | issue #10; pergunta: como liberar o login falso no container; resposta: "Variável explícita (Recomendado)" | active | 2026-12-16 |
| AD-008 | O que todo recurso da API repete - ler o corpo JSON e os filtros, a `Idempotency-Key`, a página, a recusa com `campos` e a falha sem dado da pessoa no log - fica em `backend/internal/request`. Cada recurso novo usa esse pacote em vez de copiar | entrevistas (#33) são o segundo recurso com as mesmas regras das candidaturas | active | 2026-12-16 |
| AD-004 | Commits locais e push na branch da feature, sem linha de co-author do Claude. Mensagem em inglês e no padrão Conventional Commits, como `feat: implement endpoint`. Quem abre o PR é o usuário | pedido do usuário | active | 2026-12-14 |
