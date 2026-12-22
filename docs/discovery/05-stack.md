# Discovery 05 — Stack e arquitetura

Lead: Architect (perguntas conduzidas pelo Project Manager) · Date: 2026-12-22 · Status: Confirmed by user (2026-12-22)

## Decisions
- Uso privado, até ~10 pessoas, custo R$ 0, sem domínio próprio.
- Site: React + TypeScript + Vite (já existe) na Vercel, como PWA.
- API: Go (já existe) na Vercel.
- Banco: Postgres no Neon, com sqlc e goose.
- Robô: o atual em Node, no Render grátis (as regras da Vercel proíbem scrapers).
- Busca: cron da Vercel de hora em hora; cada pessoa escolhe até 2 horários, e a escolha fica no banco.
- Login próprio por e-mail e senha; o dono aprova quem entra.
- E-mail: Gmail do projeto, por SMTP com senha de app.
- Testes: no PC por enquanto; o destino é o GitHub Actions quando a conta for desbloqueada. Vercel e Render publicam.
- Falha na busca: fica registrada e o dono recebe um e-mail.

## Open questions
- Rodar a busca 1x/dia por 5 dias no Render para ver se o LinkedIn bloqueia (proposta do PM) — usuário — antes de construir a busca.
- A API em Go na Vercel ainda não foi testada (plano B: Render) — Architect — antes da primeira publicação.
- Como travar a publicação quando os testes do GitHub falharem — Architect — quando a conta for desbloqueada.

## Skipped
None
