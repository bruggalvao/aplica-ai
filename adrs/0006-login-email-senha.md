# ADR 0006 — Login próprio, com e-mail e senha

Status: Accepted · Date: 2026-12-22 · Jira: TODO (projeto ainda sem chave)

## Context
- Até 10 pessoas entram por convite do dono, que também pode bloquear. Cada uma vê só os próprios dados.
- A API já tem sessões e proteção de rotas, mas o login é pelo Discord, e a conta exige um `discord_id`.
- Login social (OAuth) fica para depois.

## Options
| Option | Pros | Cons |
|---|---|---|
| Login próprio na API | Aproveita as sessões, sem serviço novo | A segurança da senha é responsabilidade nossa |
| Serviço de login (Neon Auth, Clerk) | Recuperação de senha pronta | Mais um serviço com dados pessoais, refaz as sessões |
| Manter o Discord | Já funciona | O usuário não quer |

## Decision
Login próprio na API, com e-mail e senha, e dois papéis: dono e convidado.

## Consequences
- A senha é guardada só como hash Argon2id. Convites e pedidos de nova senha têm validade, valem uma vez e também são guardados como hash.
- O limite de tentativas fica no banco ([ADR 0002](0002-api-go-na-vercel.md)).
- Pedir nova senha dá a mesma resposta, exista ou não a conta.
- Trocar a senha ou ser bloqueado encerra as sessões abertas.
- O código do Discord sai, com migração para tirar a exigência do `discord_id`.
- Toda mudança aqui passa pelo Security e leva `risk:high`.
