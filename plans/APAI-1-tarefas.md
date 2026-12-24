# APAI-1: quebra em Stories e Tasks

Spec: `specs/001-acesso-por-convite.md` (aprovada em 2026-12-22). Decisões: ADRs 0002, 0006, 0009 e 0010. Desenho: `docs/visuals/APAI-1/1` a `5`.
Estado: aprovado pelo usuário em 2026-12-22 (desenho, telas e Playwright). Cada Task é um PR e ganha seu `plans/<KEY>.md`.
Jira: Story A = APAI-2, B = APAI-3, C = APAI-4, D = APAI-5. T1 a T11 = APAI-6 a APAI-16 (em ordem), T12 = APAI-17, T13 = APAI-18, T14 = APAI-19.
"C7" quer dizer critério de aceite 7 da spec.
Mudança de 2026-12-24, decidida pelo usuário: a v1 não envia e-mail (`specs/001-emenda-sem-email.md`, ADR 0010). T10, T11 e T12 mudaram. O envio foi para a v2 (APAI-32).

## Ordem

Ordem em duas frentes, aprovada pelo usuário em 2026-12-22 (substitui a fila única).

```mermaid
flowchart LR
  T1[T1 API: criar conta] --> T2[T2 API: entrar]
  T2 --> T3[T3 API: sessão de 30 dias]
  T2 --> T5[T5 Telas: entrar e criar conta]
  T4[T4 Teste de telas] --> T5
  T3 --> T7[T7 API: convites]
  T5 --> T6[T6 Tirar o Discord]
  T7 --> T6
  T5 --> T8[T8 Tela Convidados]
  T7 --> T8
  T8 --> T9[T9 Bloquear]
  T6 --> T10[T10 API: nova senha]
  T9 --> T10
  T9 --> T11[T11 Telas: nova senha]
  T10 --> T11
  T12[T12 Teste na Vercel] --> T13[T13 Limite por origem]
  T13 -.-> P[Primeira publicação]
  T11 -.-> P
```

| Rodada | Frente 1 | Frente 2 |
|---|---|---|
| 1 | T3: sessão de 30 dias | T5: telas de entrar e criar conta |
| 2 | T7: API de convites | T12: teste na Vercel, quando o usuário liberar |
| 3 | T6: tirar o Discord | T8: tela Convidados |
| 4 | T9: bloquear | APAI-30: telas da v1 |
| 5 | T10: API da nova senha | T12, se ainda não saiu, e depois T13: limite por origem no login |
| 6 | T11: telas da nova senha | |

Regras para as duas frentes:

- Cada tarefa tem sua própria worktree e seu próprio PR. Ninguém troca o branch da pasta principal.
- O contrato da API sai no plano. Quem entra por último se atualiza com a `main` e repete os testes.
- T6 e T10 mexem no banco, em rodadas diferentes.
- Telas iguais seguem em fila: Convidados (T8, T9, T11) e Entrar (T5, T11).
- T6 mexe em quase todos os testes da API: nenhuma outra tarefa de API na mesma rodada.
- No máximo duas tarefas em programação ao mesmo tempo. Com um só Coder, ele adianta a próxima enquanto a anterior está em revisão.
- T8 e T11 podem começar com respostas simuladas, com o contrato definido; só entram na `main` depois da API real e de um teste com ela.

| Task | Story | Depende de | risk:high | Critérios |
|---|---|---|---|---|
| T1 API: criar conta e primeiro acesso | A | OK no desenho, Go e Docker | sim | C2, C3, C6, C20 |
| T2 API: entrar e limite de tentativas | A | T1 | sim | C7, C8 |
| T3 API: sessão de 30 dias | A | T2 | sim | C9, C10 |
| T4 Preparar teste de telas | A | OK na ferramenta | não | nenhum direto |
| T5 Telas: entrar e criar conta | A | T2, T4 | sim | C2, C3, C6, C7, C8, C10 |
| T6 Tirar o Discord | A | T5, T7 | sim | C21 |
| T7 API: convites | B | T3 | sim | C1, C3, C4, C5, C19 |
| T8 Tela Convidados | B | T5, T7 | sim | C1, C4, C5, C19 |
| T9 Bloquear e desbloquear | C | T8 | sim | C15, C16, C17, C18 |
| T10 API: nova senha | D | T6, T7, T9 | sim | C6, C13, C14, C22 |
| T11 Telas: nova senha | D | T9, T10, APAI-30 | sim | C6, C11, C13, C14, C22 |
| T12 Teste pequeno na Vercel | infra | OK para publicar | sim | risco aberto da spec |
| T13 Limite por origem no login (APAI-18) | infra | T12, antes de publicar | sim | achado da Segurança |
| T14 Recusar senhas comuns (APAI-19) | infra | OK do usuário | sim | fora da spec 001 |

Mudanças de escopo junto com a nova ordem: T5 também tira os textos do Discord das telas (antes na T6); T9 confere o bloqueio também no login e na sessão; T6 também tira do README o link para o portal do FastApply.

`risk:high` porque quase tudo mexe em login, permissão ou dado pessoal. O Security confirma a etiqueta.

## Story A: o dono entra com e-mail e senha

**T1. API: criar conta e primeiro acesso** (risk:high)
- Migração que só acrescenta: em `account` entram `email`, `password_hash`, `owner`, `blocked_at`, e `discord_id` deixa de ser obrigatório; tabela `invite`.
- Rotas `POST /v1/invites/check` e `POST /v1/accounts`.
- Aceite:
  - Convite válido devolve o e-mail; criar a conta apaga o convite na mesma transação e já deixa a pessoa logada (C2).
  - Convite usado, trocado, cancelado ou com mais de 24 horas é recusado sem criar conta (C3).
  - Senha com 7 caracteres é recusada, com 8 sem símbolo é aceita (C6).
  - Sem dono, só o link com o código da configuração cria a primeira conta, sempre com o e-mail da configuração. Com dono, o código não serve mais (C20).
  - Dois pedidos simultâneos com o mesmo convite criam uma conta só. ` Ana@X.com ` e `ana@x.com` são o mesmo e-mail.

**T2. API: entrar e limite de tentativas** (risk:high)
- Rota `POST /v1/auth/login`, tabela `login_failure`; `GET /v1/account` passa a devolver `email` e `dono`.
- Aceite:
  - E-mail inexistente e senha errada dão a mesma resposta, com custo de cálculo equivalente (C7).
  - Depois de 10 erros em 15 minutos, a tentativa seguinte espera, mesmo com a senha certa e mesmo com várias tentativas ao mesmo tempo. Vale também para e-mail sem conta (C8).
  - O limite continua valendo após reiniciar a API.

**T3. API: sessão de 30 dias** (risk:high)
- Aceite:
  - 29 dias sem usar: continua logada e o prazo volta a 30 dias, no banco e no cookie. Mais de 30: precisa entrar (C9).
  - Sair encerra só aquele aparelho (C10).
- `TestSessionEndsSevenDaysAfterTheLoginEvenIfUsed` muda junto com a regra. O PR explica o motivo; o teste não é apagado.

**T4. Preparar teste de telas**
- Playwright no `frontend/`, com um teste que abre o app local e o comando registrado no `AGENTS.md` (o Coder propõe a linha, o PM inclui).
- Aceite: o teste passa localmente e falha se a tela inicial não abrir.

**T5. Telas: entrar e criar conta** (risk:high)
- Telas do Designer em `docs/visuals/APAI-1/`: entrar, criar conta, link que não vale mais, outra conta logada, sem internet.
- Aceite:
  - E-mail fixo, aviso de privacidade visível antes de criar, e a pessoa termina no Perfil (C2). Link morto mostra a tela própria (C3).
  - Mensagens de senha curta, credencial errada e espera (C6, C7, C8). Sair volta para Entrar (C10).
  - Com outra conta logada, pede para sair antes. Sem internet, avisa e não salva. Os botões travam enquanto enviam.
- O primeiro acesso do dono usa a mesma tela do convite, com e-mail fixo.

**T6. Tirar o Discord** (risk:high, apaga dados)
- Sai o pacote `discord`, rotas, configuração `DISCORD_*`, `compose.yaml`, `.env.example`, READMEs, `PRODUTO.md` e textos do portal. Os testes de `application` e `interview` passam a entrar com e-mail e senha.
- Migração final: apaga contas sem e-mail e os dados delas, remove as colunas do Discord e torna `email` e `password_hash` obrigatórios. Hoje não há nada publicado, então só somem dados de teste local. O PR confirma isso antes.
- Aceite: nenhuma tela ou rota cita o Discord (C21); os testes de `application` e `interview` continuam cobrindo o mesmo. Migrações antigas, `.specs/` e ADRs guardam a história e não mudam.

## Story B: o dono convida

**T7. API: convites** (risk:high)
- Rotas do dono: `GET /v1/guests`, `POST /v1/invites`, `DELETE /v1/invites/{id}`.
- Aceite:
  - O link só aparece na resposta da criação; a lista nunca o devolve (C1).
  - Gerar outro para o mesmo e-mail mata o anterior; cancelar também (C3, C4). Pedidos simultâneos deixam só um convite.
  - E-mail com conta é recusado sem gerar link (C5).
  - Convidado recebe 403 em todas as rotas do dono, e pessoa sem login recebe 401 (C19).

**T8. Tela Convidados** (risk:high)
- Aceite: gerar, ver uma vez e copiar (C1); trocar e cancelar convite pendente (C4); aviso de e-mail com conta (C5); convidado não vê o menu nem abre a tela pelo endereço (C19); toque duplo não gera dois.

## Story C: o dono bloqueia

**T9. Bloquear e desbloquear, API e tela** (risk:high)
- Rotas `PUT` e `DELETE /v1/guests/{id}/block`.
- Aceite:
  - Bloquear encerra as sessões na mesma transação. A ação seguinte da pessoa é recusada e os dados continuam no banco (C15).
  - Bloqueada com senha certa vê "acesso bloqueado"; com senha errada, a mensagem comum (C16).
  - Desbloqueada entra com a mesma senha (C17). O dono não consegue se bloquear, nem direto pela API (C18).
- **Parte que fica para depois:** a busca automática parar e voltar (C15, C17) só pode ser testada quando ela existir. A spec da busca precisa levar esse critério; aqui fica pronta a marca `blocked_at` que ela vai consultar.

## Story D: recuperar a senha

**T10. API: nova senha** (risk:high)
- Rotas `POST /v1/auth/password` e, só do dono, `POST /v1/guests/{id}/password-reset`. Tabela `password_reset`. Variável `DONO_CODIGO_SENHA`, vazia por padrão.
- Aceite:
  - O dono gera o link; ele vale 1 hora e uma vez, e gerar outro mata o anterior (C13).
  - Conta bloqueada não recebe link, e bloquear apaga o que existia.
  - Trocar a senha encerra todas as sessões e mata o link (C14). Senha curta é recusada (C6).
  - Com o código de emergência na configuração, o dono cria uma senha nova, uma vez por código. Sem ele, o caminho não existe (C22).
- O PR leva também a emenda para a spec 001, o PRD, a nota da v2 e o ADR 0010.

**T11. Telas: nova senha** (risk:high)
- Aceite: "Esqueci minha senha" diz para pedir um link a quem convidou, sem formulário (C11); abrir o link, criar a senha e voltar para Entrar (C6, C14, C22); link morto mostra a tela própria; o dono gera e copia o link em Convidados (C13).

## T12. Teste pequeno na Vercel (risk:high, infra)
- Publicação descartável, sem dados reais. Precisa do OK do usuário para publicar.
- Aceite: a API em Go responde, e fica registrado qual endereço de internet da pessoa chega à API pelo portal.
- Aceite: Duas pessoas em redes diferentes chegam à API com endereços diferentes, e não dá para inventar o endereço chamando a API por fora do portal. Se falhar, não publicar: corrigir `API_PROXIES` ou desligar o limite por origem.
- Não trava a programação, trava a primeira publicação. Se falhar, o Architect escreve um ADR novo.

## Decisões técnicas para o Coder

- **Tokens:** 32 bytes aleatórios. O banco guarda só o hash. No link ficam depois do `#` (`#convite/<token>`, `#nova-senha/<token>`), para não chegar aos logs do servidor. A API os recebe no corpo do pedido.
- **`invite`:** a linha só existe enquanto está pendente. Usar ou cancelar apaga; gerar de novo sobrescreve (`email` único).
- **Primeiro acesso:** a configuração tem o e-mail do dono e um código secreto de 32 caracteres ou mais. Só o e-mail não basta: quem o conhecesse poderia criar a conta de dono antes. Índice único parcial garante no máximo um dono.
- **Senha:** Argon2id (`golang.org/x/crypto/argon2`, dependência nova), parâmetros guardados junto ao hash. Tamanho máximo técnico para não gastar memória. E-mail inexistente calcula um hash de mentira.
- **Limite:** conta por e-mail digitado, guardado como hash. A tentativa é reservada antes de conferir a senha. Entrar ou trocar a senha limpa os erros. No login, o limite por endereço de internet só volta depois do T12. Em conferir convite e criar conta ele já vale, com contador próprio (APAI-6).
- **Nova senha:** um link vivo por conta; gerar outro substitui. Bloquear apaga o link. Não há rota pública para pedir link.
- **Senha do dono:** código de emergência em variável própria, separada do primeiro acesso. O banco guarda o hash do último usado, para cada código valer uma vez.
- **E-mail:** nenhum na v1 (ADR 0010).
- **Proteções que ficam:** todas as rotas novas que alteram algo passam pelo `sameSite` atual (`backend/internal/auth/auth.go`), inclusive as sem login. O cookie segue `HttpOnly`.
- **Erros:** 401 `credenciais_invalidas`, 403 `acesso_bloqueado`, 403 para ação só do dono, 429 com o tempo de espera.
- **Contrato:** `backend/api/openapi.yaml`, regra do `AGENTS.md`. A spec cita `docs/api/openapi.yaml`, caminho que não vale neste projeto.
- `GET /v1/sessions` e `DELETE /v1/sessions/{id}` não mudam.

## Riscos aceitos ou para revisão

| Ponto | Proposta | Quem revisa |
|---|---|---|
| O link manual permite ao dono entrar na conta do convidado | Aceitar e registrar no log quando for gerado | Security |
| Quem sabe o e-mail de alguém pode travar o login dele por 15 minutos | Aceitar: quem já está logado continua, e a nova senha, pelo link do dono, destrava | Security |
| Senhas como `12345678` passam na regra de 8 caracteres | Fora da spec; avaliar uma lista de senhas comuns depois | Security, PM |
| Quem tiver o código de emergência antes do uso toma a conta do dono | Aceitar: vazio por padrão, vale uma vez, uso no log e saída da configuração logo depois | Security |
| Quem esquece a senha depende de o dono responder | Aceitar na v1; o e-mail volta na v2 | PM |
| `criar-conta-dono.html` deixa editar o e-mail | Deixar fixo, como na tela do convite | Designer |
| `frontend/vercel.json` aponta para o servidor antigo | Corrigir antes da primeira publicação | Coder |

## Fora deste epic
O mesmo da spec: excluir conta, passar o papel de dono, trocar senha logado, lista de aparelhos, pedido de acesso, login social.
