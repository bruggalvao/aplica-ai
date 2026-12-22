# Contrato de candidaturas

O contrato que vale é o [`backend/api/openapi.yaml`](../../api/openapi.yaml), na parte **Candidaturas**. Um teste falha quando a API responde algo diferente dele.

Para ler e testar as rotas, suba a API e abra http://localhost:8080/docs.

## O que mudou da proposta da #4

A [#4](https://github.com/lucasmarujo/FastApply/issues/4) definiu os campos, os filtros, a paginação e as regras, e tudo isso continua. Ao construir a API, na [#6](https://github.com/lucasmarujo/FastApply/issues/6), mudou o seguinte:

| Assunto | Na proposta | Agora | Por quê |
|---|---|---|---|
| **Rotas** | `/v1/candidaturas`, com `/etapa`, `/notas` e `/arquivamento` | `/v1/applications`, com `/stage`, `/notes` e `/archive` | As rotas da API são em inglês. Os campos do JSON continuam em português |
| **Formato do erro** | `{"erro": {"codigo", "mensagem"}}` | RFC 9457, com `codigo`, `detail` e a lista `campos` | É o formato que a API já usava no login, e `campos` diz qual campo está errado |
| **Códigos de erro** | Em maiúsculas, como `NAO_AUTENTICADO` | `sem_sessao`, `nao_encontrado`, `conflito`, `dados_invalidos`, `validacao_falhou` e `erro_interno`. Novos: `origem_recusada` e `pedido_grande` | Os mesmos códigos valem para a API inteira |
| **Criar** | Só o corpo | Exige o cabeçalho `Idempotency-Key`, único por envio. Repetir o mesmo devolve 200 com a candidatura que já existe | Uma nova tentativa depois de uma falha de rede não cria outra candidatura |
| **`aderencia` de quem cadastra à mão** | `7` | `null` | Ninguém avaliou a vaga, e um 7 igual para todas entraria nas análises como se fosse nota |
| **Mudar etapa e notas** | Só o valor novo | Exige também a `atualizadaEm` que está na tela. Se a candidatura já mudou, responde 409 | Uma tela antiga não apaga o que foi escrito em outra aba ou aparelho |
| **Desfazer a etapa** | Não existia | `DELETE /v1/applications/{id}/stages/{em}` tira a última mudança do histórico | O portal já tem o botão Desfazer |
