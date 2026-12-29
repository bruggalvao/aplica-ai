# Plan APAI-18 — Limite por origem no login e no criar conta

ADRs: `0002`, `0006`, `0013` (da APAI-17) · Jira: [APAI-18](https://projectsbgg.atlassian.net/browse/APAI-18) · Branch: `feat/APAI-18-limite-por-origem` · Base: `origin/main` depois da APAI-17 (escrito sobre `c46090d`) · **`risk:high`** · Bloqueia a publicação

## Goal

Um computador insistindo não impede pessoas em outras redes de entrar nem de criar conta.

## Success criteria

- [ ] Com uma origem mandando 40 logins ao mesmo tempo, outra pessoa, em outra rede, entra. Hoje, com 8 conexões, ela entrou 0 de 40 vezes.
- [ ] O mesmo vale para criar conta, trocar a senha e abrir convite.
- [ ] Pedidos simultâneos não passam do limite. Hoje, 300 de 300 passam no convite.
- [ ] A contagem vale entre cópias da API e sobrevive a reinício.
- [ ] A origem só vem do que a APAI-17 provou. Cabeçalho falso não muda nada.
- [ ] Banco lento não segura vaga de cálculo além de 4 s.
- [ ] As proteções por e-mail continuam iguais.

## Files to read first

`backend/internal/auth/`: `attempts.go`, `login_limit.go`, `password_login.go`, `password.go` (`slots`), `auth.go`, `invite.go`, `account.go`, `password_reset.go`, `delete_account.go`. Testes `invite_limit_test.go`, `hashing_test.go`, `login_limit_test.go`, `delete_account_test.go`. `backend/api/openapi.yaml` (429 e 503), `docs/acesso.md`.

## Decisões

1. **O problema tem duas partes:** a mesma origem ocupa as 4 vagas de cálculo de senha, e nada conta os erros dela no login. Resolver as duas.
2. **No máximo 2 das 4 vagas por origem,** em memória. Uma pessoa insistindo deixa 2 livres, e duas pessoas na mesma casa ainda entram juntas. Vale para tudo que chama `hashing.take()`: login, criar conta, trocar senha e excluir conta. `take` passa a receber a origem. Continua recusando na hora, sem fila. Quem não consegue recebe a mesma resposta de "ocupado" de hoje.
3. **A contagem por origem vai para o banco,** no lugar do `attempts` em memória:

   | Assunto | Limite | Bloqueio | O que conta |
   |---|---|---|---|
   | `login` | 30 em 15 min | 15 min | Senha errada, inclusive em e-mail já bloqueado |
   | `convite` | 10 em 15 min | 15 min | Link inválido, igual a hoje |
   | `senha` | 10 em 15 min | 15 min | Link inválido, igual a hoje |

   O login é mais folgado porque empresa, faculdade e operadora de celular põem muita gente no mesmo endereço. Um assunto não mexe no outro.
4. **Reservar antes, devolver depois.** Mesmo desenho de `reserveAttempt`: trava curta por origem, conta, insere, confirma. Só então confere a senha ou o link. Se não foi erro da pessoa (acertou, campo inválido, ocupado, falha do servidor), **apaga só a própria linha**, pelo `id`. Acertar não zera os outros erros da origem: senão, uma conta própria serviria para zerar a contagem.
5. **Se a API cair no meio, a linha fica** e vence sozinha em 15 min. É o lado seguro.
6. **Ordem no login:** corpo válido → vaga da origem → contagem da origem → contagem do e-mail → conferir. A vaga vem antes para que uma enxurrada não vire enxurrada no banco. Uma origem bloqueada não gasta tentativa do e-mail de ninguém.
7. **Nunca segurar duas travas ao mesmo tempo.** Origem e e-mail ficam em transações separadas.
8. **Tempo máximo na busca da conta:** `FindPasswordAccount` usa `saveTimeout` (4 s). A vaga é sempre devolvida, também em erro e em `panic`.
9. **Origem desconhecida:** se o cabeçalho não puder ser lido, usa `RemoteAddr`, como hoje. Em produção isso juntaria todo mundo. Registrar no log um aviso, sem o endereço, no máximo um por minuto.
10. **Camada de fora:** uma regra de limite no firewall da Vercel barra enxurrada antes de acordar a API. O plano grátis dá uma por projeto. Quem liga é a APAI-45. **Ela não substitui esta tarefa.**

## Dados

Migração `00011_tentativa_por_origem.sql`, só acrescenta:

```mermaid
erDiagram
  ORIGIN_ATTEMPT {
    bigint id PK "identity"
    text scope "login, convite, senha"
    bytea origin_hash "SHA-256 de assunto e endereço"
    timestamptz created_at
  }
```

- Índice em `(scope, origin_hash, created_at)` e outro em `(created_at)` para a limpeza. `CHECK` em `scope`.
- Limpeza de até 100 linhas com mais de 30 min, fora da transação, como em `login_failure`.
- **O resumo não torna o endereço anônimo:** dá para descobrir testando todos. Por isso ele dura no máximo minutos em uso normal, não se liga a conta e não aparece em log. Dizer isso em `docs/acesso.md`. Security decide se precisa de chave secreta no resumo.
- Se outra PR pegar o número 00011 antes, usar o próximo.

## Steps

1. **Teste do card, vermelho primeiro:** origem A mantém 8 conexões no login por alguns segundos, origem B tenta entrar 40 vezes. B entra em todas. Repetir com criar conta.
2. Contagem: 30 erros passam e o 31º dá 429 com `Retry-After`; 300 simultâneos param no limite; duas `Auth` no mesmo banco dividem a conta; assunto não mistura; acerto devolve só a própria linha; ocupado, campo inválido e falha não contam; janela vence; IPv6 da mesma casa (`/64`) é uma origem.
3. Falsificação: endereço falso à esquerda do cabeçalho não muda a origem.
4. Banco lento: com `FindPasswordAccount` travada, a vaga volta em até 5 s.
5. Migração, consultas do sqlc, contagem, vagas por origem, tempo máximo. Tirar `attempts` da memória no fim.
6. Atualizar OpenAPI (texto do 429 e os limites), `backend/README.md` e `docs/acesso.md`.
7. Rodar o teste do card com Postgres de verdade em porta própria, nunca 5432, e pôr antes e depois na PR.

## Testes que mudam

- `hashing_test.go`: os 40 pedidos vinham de uma origem e esperavam pico de 4. Passam a vir de várias, com o **mesmo teto de 4**. Acrescentar: uma origem só chega a 2.
- `invite_limit_test.go`: mesmas regras, agora no banco. Nenhuma expectativa afrouxa.
- `delete_account_test.go`: `origin_attempt` fica ao lado de `job` na checagem de que toda tabela tem linha da pessoa, porque não guarda conta nem e-mail. Um teste novo trava as colunas em `id`, `scope`, `origin_hash` e `created_at`. As outras comparações continuam valendo para todas as tabelas. Senha errada em excluir conta usa a vaga por origem, mas não conta em `login`.
- Testes que falham o login muitas vezes da mesma origem podem precisar de endereços diferentes. Não aumentar o limite para o teste passar.

## Proibido

Confiar em cabeçalho não provado · guardar ou registrar o endereço aberto · desligar limite por e-mail · captcha · afrouxar teste · Neon.

## Se a APAI-17 não provar o endereço

Parar e voltar ao PM. Limite por origem com endereço errado bloqueia todo mundo junto, o que é pior do que não ter. **Sem isso resolvido, não se publica.**

## Out of scope

Ataque vindo de muitas redes ao mesmo tempo · senhas comuns (APAI-19) · regra do firewall (APAI-45).

## Risk

**`risk:high`**: login, migração e bloqueio de gente de verdade.
