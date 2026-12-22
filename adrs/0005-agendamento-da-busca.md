# ADR 0005 — Relógio de hora em hora na Vercel, horários no banco

Status: Accepted · Date: 2026-12-22 · Jira: TODO (projeto ainda sem chave)

## Context
- Cada pessoa escolhe até 2 horários por dia, em hora cheia e aproximada.
- Na Vercel grátis, cada [Cron Job](https://vercel.com/docs/cron-jobs/usage-and-pricing) roda 1 vez por dia, a qualquer minuto da hora, em UTC. A Vercel já o chama de legado.
- O substituto, [Schedules](https://vercel.com/docs/schedules/limits), está em beta. No plano grátis roda até a cada 15 min, com início em até 15 min, fuso próprio e 5.000 execuções por mês.
- Nos dois, um toque pode falhar, atrasar ou se repetir, e a Vercel não tenta de novo.

## Options
| Option | Pros | Cons |
|---|---|---|
| Schedules, 1 linha de hora em hora | Mais simples e pontual, é o caminho atual da Vercel | Beta, os limites podem mudar |
| Cron Jobs, 24 linhas (uma por hora) | Funciona hoje, sem beta | Legado, em UTC, menos pontual |
| cron-job.org | Gratuito e pontual | Mais um serviço; espera só 30 s |
| Cron do Render | Junto do robô | Pago |

## Decision
Usar uma linha do Vercel Schedules, de hora em hora, no fuso `America/Sao_Paulo`. A escolha de cada pessoa fica no banco. As 24 linhas de Cron Jobs são o plano B: chamam a mesma rota, então a troca é só de configuração.

A cada toque, a API:
1. Procura quem tem a próxima busca vencida. Se não houver ninguém nem busca pendente, termina sem acordar o robô.
2. Junta cargos e cidades iguais e reaproveita resultados recentes.
3. Registra cada busca no banco, calcula o próximo horário das pessoas e só então chama o robô.
4. O robô confirma o recebimento, trabalha e entrega o resultado de cada busca à API.

## Consequences
- Um toque perdido não some: o seguinte atende quem ficou para trás, uma vez só.
- A rota exige `CRON_SECRET`. Toques e entregas repetidos não podem duplicar busca nem vaga.
- Busca sem resposta é tentada mais uma vez no toque seguinte. Se falhar de novo, fica registrada e o dono recebe um e-mail.
- São cerca de 744 toques por mês, dentro das 5.000 execuções.
- Se o próprio relógio parar, nenhum e-mail sai. Isso só aparece pela data da última busca.
- A spec da busca define por quanto tempo um resultado conta como recente.
