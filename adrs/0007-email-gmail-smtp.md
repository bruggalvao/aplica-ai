# ADR 0007 — E-mail pelo Gmail do projeto, por SMTP

Status: Accepted, adiado para a v2 pelo [0010](0010-v1-sem-email.md) · Date: 2026-12-22 · Jira: TODO (projeto ainda sem chave)

## Context
- O app envia poucos e-mails: nova senha e aviso de falha na busca.
- Não há domínio próprio, e o custo precisa ser R$ 0.
- O Render grátis [bloqueia as portas de SMTP](https://render.com/docs/free) (25, 465 e 587).

## Options
| Option | Pros | Cons |
|---|---|---|
| Gmail por SMTP, com senha de app | Simples, grátis, sem domínio | A senha de app dá acesso amplo à conta |
| API do Gmail (OAuth) | Permissão só de envio | Em modo de teste, a autorização vence em 7 dias |
| Resend e similares | Feito para isso | Para enviar a qualquer pessoa, pede domínio próprio |

## Decision
Enviar pelo Gmail do projeto, por SMTP com senha de app. Só a API envia e-mail, nunca o robô.

## Consequences
- A conta é exclusiva do projeto e usa verificação em duas etapas. A senha de app fica só nas variáveis da Vercel.
- Trocar a senha da conta Google cancela a senha de app, e o envio para até ela ser refeita.
- Falha no envio fica registrada. O link manual criado pelo dono é a reserva para nova senha.
- O envio a partir da Vercel ainda não foi testado. Entra no mesmo teste do [ADR 0002](0002-api-go-na-vercel.md).
- Se a API for para o Render, esta decisão cai junto e precisa de outro ADR.
