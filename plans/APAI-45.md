# Plan APAI-45 — Colocar no ar de verdade

ADRs: `0002`, `0003`, `0013` (da APAI-17), `0014` (novo) · Jira: [APAI-45](https://projectsbgg.atlassian.net/browse/APAI-45) · Branch: `feat/APAI-45-publicacao` · Base: `origin/main` depois de APAI-17, 18, 31 e 34 (escrito sobre `c46090d`) · **`risk:high`**

**São duas partes. A PR prepara e pode seguir sozinha. Publicar em produção só com o OK do usuário, na hora.**

## Goal

O AplicaAi está no ar, com DEV e PROD separados, e qualquer publicação pode ser desfeita sem perder dado.

## Success criteria

- [ ] Convite, login, nova senha, Perfil, excluir conta e app no celular funcionam no endereço de PROD.
- [ ] DEV usa o Neon `dev` e PROD usa o `production`. Nenhum dos dois tem a senha do outro.
- [ ] A API publicada não migra o banco ao abrir.
- [ ] Existe cópia do banco antes de cada publicação, e uma já foi restaurada em teste.
- [ ] Voltar a versão anterior foi ensaiado em DEV.
- [ ] O checklist de segurança está completo e assinado pelo Security.
- [ ] Nenhuma tela promete busca automática, e a entrada diz "Um lugar só para suas vagas e candidaturas".
- [ ] Nenhuma cópia do banco passa de 30 dias.

## Files to read first

`vercel.json`, `backend/cmd/api/main.go`, `backend/internal/config/`, `backend/internal/database/` (`Open`, `migrate`, `databasetest`), `backend/README.md` (Primeiro acesso), `docs/acesso.md`, `AGENTS.md`, `README.md`, `frontend/index.html`, `frontend/public/sem-internet.html`, `telas/Entrar.tsx` (`CHAMADA`), aviso de privacidade.

## Decisões

### Ambientes

| | DEV | PROD |
|---|---|---|
| Projeto na Vercel | `aplica-ai-dev` | `aplica-ai` |
| Endereço | `aplica-ai-dev.vercel.app` | **A confirmar** (decisão 1) |
| Publica | Sozinho, a cada merge na `main` | À mão, a partir de uma tag `vX.Y.Z` |
| Ligado ao GitHub | Sim, só a `main` | Não |
| Neon | `dev` | `production` |
| Dados | Só de teste | Reais |

1. **Dois projetos,** porque o plano grátis não deixa criar um terceiro ambiente dentro de um só. Nomes escolhidos pelo usuário em 26/12/2026: `aplica-ai` e `aplica-ai-dev`.
   - **O endereço `aplica-ai.vercel.app` já é de outro site,** com o título "AplicaAI", e não está na conta do usuário. Conferido de novo em 26/12/2026. O projeto pode se chamar `aplica-ai`, mas esse endereço não será nosso.
   - Sugestão: projeto `aplica-ai` com o endereço `aplica-ai-app.vercel.app`, acrescentado em Domains. Ele e `aplica-ai-dev.vercel.app` responderam como livres no mesmo dia. Só vira certeza ao reservar.
   - **Nunca escrever `aplica-ai.vercel.app`** em convite, documento, variável ou teste. Quem digitasse a senha lá entregaria a senha a outro site.
   - `PORTAL_URL`, `API_URL_PUBLICA` e os links de convite usam o endereço que ficou reservado de verdade.
2. **Sem publicação por PR.** Isso difere da regra geral da fábrica, e o ADR 0014 registra o motivo. O repositório é público, e uma PR de fora não pode ganhar servidor nem acesso ao banco. No `vercel.json`: `"git": { "deploymentEnabled": { "**": false, "main": true } }`. **Conferir com uma PR de teste**, porque a Vercel publica se qualquer regra que combine for verdadeira.
3. **As duas usam `API_AMBIENTE=producao`,** para DEV testar as mesmas travas. `API_URL_PUBLICA` e `PORTAL_URL` são o endereço de cada uma, e `API_PROXIES` é o medido na APAI-17.

### Migração separada (ADR 0014)

4. **Comando novo, `backend/cmd/migrar`.** Lê `BANCO_URL_DIRETA`, recusa endereço com `-pooler`, mostra o que falta aplicar e só aplica com `--aplicar`. Diz o nome do banco e do servidor, nunca usuário ou senha.
5. **Em produção, a API só confere.** Se faltar migração, não abre e escreve o motivo no log. Em desenvolvimento, continua migrando ao abrir. Separar `Open` em conectar, conferir e migrar. Para conferir, usar `HasPending` do goose, que não prende trava de sessão e por isso funciona com `-pooler`.
6. **Toda migração precisa funcionar com a versão anterior do app.** Voltar a versão não desfaz o banco. Apagar ou renomear coluna leva duas publicações.

### Copiar e voltar

7. **Duas cópias antes de publicar:** uma foto no Neon (o plano grátis guarda uma, então a anterior é trocada) e um `pg_dump` no PC, fora do repositório. O PC não tem `pg_dump`: usar a imagem `postgres:18.7-alpine3.25`, com o Docker ligado e a senha por variável de ambiente, nunca na linha de comando. Só apagar a foto antiga depois que o `pg_dump` novo foi conferido.
   - **Guardar por 30 dias** (aprovado em 26/12/2026). Vale para o PC, inclusive a cópia manual de todo mês, e para a foto do Neon. O nome do arquivo leva a data, e o roteiro lista o que venceu antes de apagar.
   - Se a única cópia boa for vencer, fazer e conferir outra antes de apagar.
   - Restaurar uma cópia traz de volta contas já excluídas. Depois de restaurar, excluir de novo as que saíram no período.
8. **Voltar o app:** `vercel rollback`. No plano grátis, só para a versão imediatamente anterior. Portal e API voltam juntos, com as variáveis antigas. Depois disso, o próximo `promote` é manual.
9. **Voltar o banco é o último recurso,** porque perde o que as pessoas fizeram depois da cópia. Só com OK do usuário. O Neon grátis também volta até 6 horas.

### Segurança

10. **Cabeçalhos no `vercel.json`:** `Content-Security-Policy` (só o próprio site, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` fechada. Os scripts escritos dentro do `index.html` e do `sem-internet.html` entram por resumo (hash), e um teste recalcula. **Sem `unsafe-inline` em script.** Se o `motion` precisar de estilo inline, liberar só estilo e explicar na PR.
11. **Cache:** `/v1` nunca fica guardado. `sw.js`, `index.html` e `/assets/*` não recebem cache longo. Os ícones têm nome fixo e ficariam velhos.
12. **Firewall:** uma regra por projeto, por endereço, 30 pedidos por minuto, nos `POST` de `/v1/auth/login`, `/v1/accounts`, `/v1/invites/check` e `/v1/auth/password`. É a camada de fora da APAI-18.
13. **Segredos** entram por `stdin` com `vercel env add NOME --environment production --type secret`. Nunca no chat, em print, no card ou no histórico do terminal.
14. **Agentes não leem o banco de produção.** Antes do primeiro convidado, sair da conta do Neon no terminal. Migração e cópia ficam em um roteiro que o usuário acompanha.

### Texto

15. A entrada promete "Sua busca por vagas no piloto automático." e "O AplicaAi procura vagas todo dia." **Isso ainda não existe.**
   - **Título aprovado em 26/12/2026:** "Um lugar só para suas vagas e candidaturas".
   - **Linha de baixo:** fica só "Você escolhe onde se candidatar.", que já está na tela e é verdade. Não escrever que a busca "chega em breve".
   - Os desenhos antigos de `docs/visuals/` ficam como histórico.

## Steps: a PR

1. Testes primeiro: `migrar` recusa `-pooler`, sem `--aplicar` não muda nada, mostra pendentes, não vaza senha em erro; a API em produção não abre com migração pendente e **não cria tabela**; em desenvolvimento migra como hoje.
2. Testes do `vercel.json`: cabeçalhos, resumos dos scripts, só a `main` publica, região `gru1`.
3. Rodar o Playwright com os cabeçalhos do `vercel.json` aplicados na prévia local. Qualquer bloqueio da CSP no console derruba o teste.
4. Trocar o texto da entrada em `Entrar.tsx` (`CHAMADA`), com teste do título novo e outro que proíbe "piloto automático" e "todo dia".
5. `docs/publicar.md`: roteiro de publicar, copiar, restaurar e voltar.
6. Atualizar `AGENTS.md`, `README.md`, `backend/README.md` e `docs/acesso.md` ("Nada foi publicado" deixa de valer só no dia da publicação). Em `docs/acesso.md`, "por mais algumas horas" vira "por até 30 dias".
7. **Regra para o `AGENTS.md`:**
   > - Production never migrates on start. Run `backend/cmd/migrar` over the direct connection (never `-pooler`), on `dev` first, then `production`.
   > - Before each production release: green checks, a verified `pg_dump` outside the repo and a Neon snapshot.
   > - A migration must work with the previous app version. Production releases and database restores need the user's OK.

   Trocar também a linha antiga sobre `frontend/vercel.json`.

## Roteiro: DEV

1. Ligar `aplica-ai-dev` ao GitHub, configurar, migrar `dev`, publicar.
2. Passar o roteiro inteiro com contas de teste, inclusive instalar no iPhone e no Android de verdade (APAI-31).
3. Ensaiar: voltar a versão e restaurar o `pg_dump` em um banco vazio e local, em porta própria. Contar as linhas.

## Roteiro: PROD, com OK na hora

```mermaid
flowchart TD
  A[Cinco checks verdes e DEV conferido] --> B[OK do usuário] --> C[pg_dump conferido e foto no Neon]
  C --> D[Migrar production pela conexão direta] --> E[Tag e publicação]
  E --> F{Conferência passou?}
  F -->|Sim| G[Primeiro acesso do dono]
  F -->|Não| H[Voltar a versão e avisar]
```

1. Antes da primeira vez, olhar o que há em `production`. **Deve estar vazio.** Se tiver qualquer conta, parar: a migração 00006 apaga contas sem e-mail.
2. Publicar de uma cópia limpa da tag, sem `.env`. O endereço muda na hora, e na primeira vez não há versão anterior: se falhar, pausar o projeto.
3. Conferir: portal abre, `GET /v1/account` dá 401, `/docs` e `/openapi.yaml` não mostram a API, cabeçalhos presentes, `POST` de outra origem é recusado, log sem dado pessoal.
4. **Primeiro acesso:** gerar o código direto em um arquivo local, configurar `DONO_EMAIL` e `DONO_CODIGO`, publicar, e o usuário cria a conta. Depois apagar as duas variáveis, publicar de novo e apagar o arquivo.
5. Convidar uma pessoa de teste, entrar pelo celular, trocar a senha e excluir essa conta.

## Checklist de segurança

- [ ] APAI-17 e APAI-18 fechadas e medidas neste endereço, com duas redes.
- [ ] CSP sem `unsafe-inline` em script e sem erro no console.
- [ ] Nenhum segredo no repositório, no log da montagem ou no portal montado.
- [ ] Senhas de DEV e PROD diferentes. `DONO_*` vazias depois do uso.
- [ ] PR de fora não publica. Endereços gerados pedem login da Vercel.
- [ ] Regra do firewall ligada e testada.
- [ ] Duas etapas ligadas nas contas da Vercel, do Neon e do GitHub, se o usuário aceitar.
- [ ] Uso do plano grátis olhado na primeira semana (4 horas de processador por mês).
- [ ] `docs/acesso.md`, e qualquer tela que fale de cópias, diz "até 30 dias". Nada mais velho no PC nem no Neon.
- [ ] Nenhum link aponta para `aplica-ai.vercel.app`.

## ADR 0014, rascunho

> **ADR 0014 — Migração separada da abertura da API em produção** · Status: Proposed · Jira: APAI-45 · Substitui em parte o 0003
> **Context:** na Vercel, a API abre várias vezes e em várias cópias. Migrar nessa hora atrasa a entrada, pede conexão direta e altera o banco sem ninguém acompanhar.
> **Options:** migrar ao abrir (nenhum passo a mais; altera dado sem controle) · migrar na montagem da Vercel (automático; a montagem ganha acesso total ao banco) · comando separado (um passo a mais; cópia antes, conexão certa, alguém olhando).
> **Decision:** comando `migrar`, pela conexão direta, `dev` antes de `production`. A API publicada só confere. PR não gera publicação, porque o repositório é público e ela alcançaria o banco `dev`.
> **Consequences:** publicar exige ordem, e a API não abre com migração pendente. Em DEV, uma PR com migração precisa migrar `dev` antes do merge, ou DEV fica fora do ar até alguém migrar.

## Testes que mudam

Os que usam `database.Open` continuam migrando, pela função de desenvolvimento. Nenhum é apagado.

## Proibido

Publicar em PROD sem OK na hora · migrar por `-pooler` · copiar dado de `production` para `dev` · restaurar por cima de `production` sem OK · guardar cópia no repositório ou no Jira · desligar a proteção da `main`.

## Out of scope

Busca de vagas · e-mail (v2) · endereço próprio · publicação automática em PROD · cópia semanal automática (tarefa própria).

## Precisa do usuário

**Aprovado em 26/12/2026:** nomes `aplica-ai` e `aplica-ai-dev`, cópias por 30 dias no PC e o título novo da entrada.

**Falta:**

- **O endereço de PROD,** porque `aplica-ai.vercel.app` já tem dono. Sugestão: `aplica-ai-app.vercel.app`. Só trava a parte de PROD.
- OK final para publicar em PROD, na hora, com DEV conferido.
- Entrar na Vercel e no Neon pelo terminal.
- Um iPhone e um Android para o teste final.

## Risk

**`risk:high`**: produção, migração, segredos e dados reais.
