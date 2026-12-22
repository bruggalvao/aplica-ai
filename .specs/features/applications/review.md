verified_sha: 9393042492f3db0f8ebf5e66b7f6d36cb8101496

# Revisão: Salvar e listar candidaturas (#6)

**Veredito:** faz o que o pedido e o plano pedem, com uma ressalva pequena no critério 14. Nenhum problema de dado perdido, trocado, duplicado ou visto por outra conta. As respostas Q1 a Q6 foram cumpridas.

**Como foi conferido:** leitura do pedido, das respostas e de cada linha de `## Must never` contra o código e o SQL; `go vet` e `go test ./...` passaram numa cópia do commit fora do repositório; uma sonda, em três bancos temporários `test_*`, já apagados. O banco `fastapply` e a API da porta 8080 não foram usados.

## Findings

1. **Baixa - a contagem da lista pode ler a tabela `application` inteira (critério 14).** O critério pede índice "num banco com outras contas", sem dizer o tamanho delas. Isso só vale na distribuição que o teste usa, e depois de um `VACUUM`. O `explain.md` afirma "Nenhuma consulta lê uma tabela inteira" sem essa condição. A página usou índice em todos os casos, e a contagem levou no máximo 2,5 ms: nestes tamanhos é uma escolha razoável do PostgreSQL, não lentidão.
   - Sonda: `EXPLAIN (ANALYZE) EXECUTE` de `listApplications` e `countApplications`, com os dados do próprio `explain_test.go`, para a conta de 10.000.
   - 10.000 + 30 contas de 1.000, só com `ANALYZE` (sem `VACUUM`), contagem sem filtro: `Seq Scan on application ... rows=10000`, 2,5 ms.
   - 10.000 + 30 contas de 10, e 10.000 + 30 contas de 100, com `VACUUM ANALYZE`: `Seq Scan on application` na contagem sem filtro (também no modo `auto`, o padrão) e, com `force_custom_plan`, na contagem por plataforma e por busca; de 0,8 a 2,0 ms.
   - Saída possível: registrar a condição no critério e no `explain.md`. Mudar a consulta não parece valer a pena.

## Notes

Nenhuma foi sondada; vêm da leitura.

- `busca` com mais de 200 caracteres recebe 400. Está no contrato, mas não no critério 13, e empresa e cargo juntos podem chegar a 401 caracteres.
- O limite de 200 (e o de 10.000 das notas) conta code points: um nome enviado com acentos decompostos (NFD) é recusado antes de 200 letras visíveis.
- `empresa` ou `cargo` só com caracteres invisíveis, como U+200B, passa como texto preenchido; U+2028 também passa, apesar da mensagem "em uma linha".
- O total e a página vêm de duas consultas sem transação; uma gravação entre elas pode deixar `total` e `dados` diferentes por um instante.
- Gravar notas iguais às atuais aumenta `atualizadaEm`, ao contrário de etapa e arquivar; outra aba aberta recebe 409 sem que o texto tenha mudado. O critério 19 não trata esse caso.
- O corpo `null` é JSON válido e recebe 422 com os campos que faltam, não 400; nada é salvo.
- Com o corpo inválido, um id de outra conta recebe 422 em vez de 404. O mesmo vale para um id que não existe, então não revela nada.
- Ainda falta, da definição de pronto: anexar o `explain.md` ao card e levar o código para a `main`.
