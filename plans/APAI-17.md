# Plan APAI-17 — Teste pequeno na Vercel

ADRs: `0002`, `0003` · Jira: [APAI-17](https://projectsbgg.atlassian.net/browse/APAI-17) · Branch: `feat/APAI-17-teste-na-vercel` · Base: `origin/main` (escrito sobre `c46090d`) · **`risk:high`** · V1 sem e-mail

**Publica algo na internet. O usuário liberou em 26/12/2026: teste pequeno, sem dados reais, com banco temporário no Neon.**

## Goal

Saber, com medição, se a API em Go funciona na Vercel junto do portal e qual endereço de visitante ela pode confiar.

## Success criteria

- [ ] A API responde em `gru1`, pelo mesmo endereço do portal.
- [ ] Duas redes diferentes chegam à API com endereços diferentes, e o valor de `API_PROXIES` está escrito.
- [ ] Mandar um endereço falso não muda o que a API vê.
- [ ] Não existe caminho até a API que escape disso.
- [ ] O banco usado não é o de produção e não tem dado real.
- [ ] No fim, um ADR aceito (0013) ou um plano B escolhido.

## Files to read first

`frontend/vercel.json`, `frontend/vite.config.ts`, `backend/cmd/api/main.go`, `backend/internal/config/`, `backend/internal/auth/attempts.go` (`clientAddress`), `backend/internal/auth/access.go`, `backend/internal/servidor/`, `backend/internal/database/database.go`.
Vercel: [Services](https://vercel.com/docs/services), [Go](https://vercel.com/docs/functions/runtimes/go), [cabeçalhos](https://vercel.com/docs/headers/request-headers).

## Decisões

1. **Testar primeiro um projeto só, com dois serviços** (Vercel Services). O ADR 0002 dizia dois projetos, mas ali a segunda parada apaga o endereço do visitante e a API ganha um endereço próprio, que dá para chamar por fora. Com serviços, a API não tem endereço próprio, e portal e API voltam de versão juntos. O preço: Services e Go estão em beta.
2. **`vercel.json` na raiz do repositório.** `frontend/vercel.json` sai.
   ```json
   {
     "$schema": "https://openapi.vercel.sh/vercel.json",
     "regions": ["gru1"],
     "services": {
       "portal": { "root": "frontend/", "framework": "vite" },
       "api": { "root": "backend/", "framework": "go" }
     },
     "rewrites": [
       { "source": "/v1/(.*)", "destination": { "service": "api" } },
       { "source": "/(.*)", "destination": { "service": "portal" } }
     ]
   }
   ```
   **Ainda não montado.** `vercel build` no Windows falhou por permissão de criar atalhos. Conferir no passo 3 se `regions` vale para o serviço em Go.
3. **`PORT`:** a API escuta em `API_ENDERECO`. Se ele estiver vazio e `PORT` existir, escuta em `:PORT`. Os dois vazios continuam sendo erro.
4. **Ficam fora do ar:** `/docs`, `/openapi.yaml` e `/healthz` não têm regra, então caem no portal. O sinal de vida é `GET /v1/account` responder 401.
5. **Projeto `aplica-ai-dev`,** criado agora e reaproveitado na APAI-45 como ambiente DEV. Sem ligar ao GitHub ainda. Na Vercel, a primeira publicação de um projeto é sempre "produção" daquele projeto: aqui isso não é a produção do AplicaAi. `aplica-ai-dev.vercel.app` parecia livre em 26/12/2026.
6. **Banco:** ramo temporário do Neon, criado a partir de `dev` e apagado no fim. Antes, conferir que `dev` só tem dado de teste. **A API migra ao abrir e a migração 00006 apaga contas sem e-mail**, por isso nunca `production`.
7. **Rota de medição só em um ramo descartável,** nunca na PR. Protegida por código aleatório, devolve apenas: `X-Forwarded-For`, `RemoteAddr`, origem calculada, `Host`, `VERCEL_REGION`, identificador da cópia e pedidos simultâneos. Nunca cookies, variáveis ou `BANCO_URL`.
8. **Endereço de pessoa não entra em arquivo, card ou PR.** Registrar "rede A, rede B, diferentes", com o número final trocado.

## Steps

1. Teste primeiro: `PORT` sozinho, `API_ENDERECO` sozinho, os dois (vale `API_ENDERECO`), nenhum e porta inválida. Implementar.
2. Criar o `vercel.json` da raiz e um teste que confere: região `gru1`, `/v1` antes da regra geral, nenhum endereço externo.
3. **Primeira parada: montar.** Publicar com `npx vercel` a partir de uma cópia limpa do repositório, sem `.env`. Se não montar com Services, parar e testar o plano B.
4. Configurar, passando os valores por `stdin`: `API_AMBIENTE=producao`, `API_URL_PUBLICA` e `PORTAL_URL` com o mesmo `https`, `BANCO_URL` com `-pooler`, `API_PROXIES=2` (o plano previa `1`; a medição mostrou `2`, ver [ADR 0013](../adrs/0013-portal-e-api-no-mesmo-projeto.md)). Sem `DONO_*`.
5. Medir:

   | O que | Como | Passa quando |
   |---|---|---|
   | Endereço | Wi-Fi e celular no 4G | São diferentes e iguais ao real de cada rede |
   | Falsificação | `X-Forwarded-For`, `X-Real-IP` e `X-Vercel-Forwarded-For` falsos, um e vários | A origem calculada não muda |
   | Outra entrada | O endereço gerado de cada publicação | Está protegido ou dá a mesma origem |
   | Mesmo site | `POST` pelo portal e por outra origem | O primeiro passa, o segundo dá `origem_recusada` |
   | Cookie | Resposta de login de uma conta de teste | `__Host-`, `Secure`, volta no pedido seguinte |
   | Região | `VERCEL_REGION` | `gru1` |
   | Partida | Primeiro pedido após 15 min parado, 5 vezes, e pedidos seguidos | Abaixo dos 10 s em que o portal desiste |
   | Simultâneos | 20 pedidos juntos ao login, com conta de teste | Anotar cópias e pedidos por cópia, para a APAI-18 |
   | Volta de versão | Publicar duas e voltar uma | Portal e API voltam juntos |

6. **Decidir `API_PROXIES`** pelo que foi visto. Se o endereço não bater com a rede, não ajustar no chute: plano B.
7. Apagar a publicação de medição, o ramo descartável e o ramo temporário do Neon. Mostrar a lista antes de apagar. O projeto fica, pausado, para a APAI-45.
8. Escrever o ADR 0013 com os números. Security confere antes do merge.

## Plano B, nesta ordem

1. **Dois projetos,** com o portal mandando à API um segredo no cabeçalho e o endereço do visitante em outro. A API recusa quem não traz o segredo. Medir tudo de novo.
2. **API fora da Vercel.** Novo ADR e conversa com o usuário, porque muda custo ou espera.

## ADR 0013, rascunho

O texto final, com os números, está em [`adrs/0013`](../adrs/0013-portal-e-api-no-mesmo-projeto.md).

> **ADR 0013 — Portal e API no mesmo projeto da Vercel** · Status: Proposed · Jira: APAI-17 · Substitui em parte o 0002
> **Context:** a API precisa ver o endereço real do visitante para limitar tentativas. Com dois projetos, a API tem endereço próprio e a segunda parada reescreve o cabeçalho.
> **Options:** um projeto com serviços (mesma origem, uma porta de entrada, volta de versão junta; em beta) · dois projetos com segredo entre eles (mais estável; mais uma peça e um segredo para cuidar) · API em outro lugar (servidor comum; custo ou espera para acordar).
> **Decision:** um projeto por ambiente, com os serviços `portal` e `api`, em `gru1`, e `API_PROXIES` igual ao medido.
> **Consequences:** `vercel.json` fica na raiz; portal e API publicam sempre juntos; se a Vercel mudar o beta, o plano B está descrito e a API não depende dela.

Só vira `Accepted` se todas as linhas da medição passarem.

## Proibido

Neon `production` · dado real · mostrar ou commitar `BANCO_URL` · levar a rota de medição para a `main` · confiar em cabeçalho que a medição não provou · porta 5432.

## Out of scope

Limite por origem (APAI-18) · publicação para uso, cabeçalhos e migração separada (APAI-45) · e-mail (v2).

## Precisa do usuário

Já liberado em 26/12/2026: publicar o teste e criar o ramo temporário no Neon. Falta: entrar uma vez na Vercel pelo terminal · abrir um link no celular, fora do Wi-Fi.

## Risk

**`risk:high`**: infraestrutura e origem do visitante.
