# Discovery 02 — Usuários e fluxos

Lead: Project Manager · Date: 2026-12-22 · Status: Confirmed by user (2026-12-22)

## Decisions
- O dono administra; convidados (até ~10) entram por link de convite. Pedido de acesso fica para o futuro.
- O dono pode bloquear alguém; cada pessoa vê só os próprios dados.
- Perfil: cargos, nível, cidade e remoto/híbrido/presencial, com opção de remoto em outros países. Sem currículo em PDF na v1 (mudado em 2026-12-22); entra com o currículo adaptado (entrega 3).
- A busca roda sozinha 1x por dia, sem nota por IA (mudado em 2026-12-22): a pessoa lê os detalhes da vaga na tela.
- Na vaga: ver os detalhes, abrir o link, marcar "me candidatei", "entrevista" ou "descartar" e, se quiser, dar uma nota própria de 1 a 10.
- Senha: recuperação por e-mail (Gmail do projeto), com link manual do dono como reserva.
- Depois da v1: chave pessoal e tutorial para agentes (Muse, Claude), adaptar currículo e enviar candidatura.
- Sem CI por enquanto: só testes locais.

## Open questions
- Envio pelo Gmail: SMTP ou API do Gmail, conforme a hospedagem (algumas grátis bloqueiam SMTP) — Architect — rodada 5.
- O que o Muse aceita conectar — Architect — antes do tutorial de agentes.

## Skipped
None
