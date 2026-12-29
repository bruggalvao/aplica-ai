# ADR 0013 — Portal e API no mesmo projeto da Vercel

Status: Accepted · Date: 2026-12-29 · Jira: [APAI-17](https://projectsbgg.atlassian.net/browse/APAI-17) · Substitui em parte o [0002](0002-api-go-na-vercel.md)

## Context
- A API precisa ver o endereço real do visitante para limitar tentativas.
- O ADR 0002 previa dois projetos. Assim, a API ganha um endereço próprio, que dá para chamar por fora do portal, e a segunda parada reescreve o `X-Forwarded-For`: o endereço do visitante se perde.
- Em 29/12/2026 medimos um projeto só, com [Services](https://vercel.com/docs/services) e [Go](https://vercel.com/docs/functions/runtimes/go), no plano grátis, com banco temporário e sem dado real.

| O que | Medido |
|---|---|
| Montagem e região | Montou na primeira tentativa, em 55 s; API em `gru1` |
| Endereço do visitante | Duas redes, uma delas 4G: endereço certo nas duas e diferente entre elas, com `API_PROXIES=2` |
| Falsificação | `X-Forwarded-For` chegou como `real, interno da Vercel` em 72 de 72 pedidos; cabeçalhos falsos não mudaram a origem |
| Outra entrada | Os endereços gerados de cada publicação pedem login da Vercel (302) |
| Mesmo site e cookie | Outra origem recebe 403 `origem_recusada`; cookie `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax` |
| Primeira abertura, API e banco parados | 1,4 a 6,2 s em 5 medições; o portal desiste em 10 s |
| Pedidos seguidos | 23 a 54 ms |
| 20 logins juntos | 16 a 19 cópias da API |
| Volta de versão | Portal e API voltaram juntos |

## Options
| Option | Pros | Cons |
|---|---|---|
| Um projeto, dois serviços | Mesma origem, uma porta de entrada, volta de versão junta | Services e Go em beta |
| Dois projetos, com um segredo entre eles | Mais estável | Mais uma peça e um segredo para cuidar |
| API fora da Vercel | Servidor comum | Custo, ou espera para acordar |

## Decision
Um projeto por ambiente, com os serviços `portal` e `api`, em `gru1`, e `API_PROXIES=2`.

O valor é `2` porque a Vercel acrescenta um endereço interno depois do endereço do visitante. Com `1`, a API lia esse endereço interno, e pessoas diferentes podem dividir o mesmo limite.

## Consequences
- `vercel.json` fica na raiz, e portal e API são sempre publicados juntos.
- `API_PROXIES=2` vale só para esta montagem. Se ela mudar (outro domínio, CDN na frente, plano B), medir de novo antes de confiar no valor.
- A proteção dos endereços gerados é uma configuração do projeto na Vercel. Ela precisa ficar ligada.
- **Contagem na memória não vale entre cópias da API.** O limite de login por e-mail já fica no banco e vale em todas. Os limites por origem, em convite, criar conta e trocar a senha pelo link, ficam na memória, e cada cópia conta sozinha. Um limite por origem que valha para todas precisa ficar no banco (APAI-18).
- **Logins certos ao mesmo tempo na mesma conta podem receber 429.** A API reserva a tentativa antes de conferir a senha, e o limite é de 10 por e-mail. Cada cópia também calcula no máximo 4 senhas por vez. A medição não separou as duas causas (APAI-18).
- **Na troca de versão,** portal e API podem responder em versões diferentes por alguns segundos. Uma mudança na API precisa aceitar o portal anterior (APAI-45).
- **O banco pode demorar a acordar.** O Neon levou 3,2 s em uma medição, e a API desiste de conectar em 5 s. Se passar disso, a primeira abertura falha (APAI-45).
- Se o beta mudar, o plano B é a segunda opção acima; depois dela, a terceira, com um novo ADR.
