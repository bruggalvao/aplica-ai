# Discovery 03 — Escopo

Lead: Project Manager · Date: 2026-12-22 · Status: Confirmed by user (2026-12-22)

## Decisions
- O usuário quer o produto completo, em entregas separadas, começando pelo essencial.
- Entrega 1 (mudado em 2026-12-22): convite, bloqueio, senha por e-mail, perfil, busca diária, detalhes da vaga na tela, nota própria opcional de 1 a 10, marcação de candidaturas. Sem nota por IA.
- Telas da entrega 1: Vagas, Candidaturas, Perfil e Convidados; o resto fica escondido. Nome AplicaAi, visual atual, sem Discord.
- Vagas de tecnologia (desenvolvimento, dados, gestão e liderança), por júnior, pleno e sênior, no Brasil e no exterior.
- Fontes: todas as atuais (LinkedIn, Gupy e sites de vagas das empresas), sem login.
- Entrega 2: agentes (Muse, Claude), tela Hoje e Análises. Entrega 3: currículo adaptado.
- Entrega 4: envio automático e Integrações. Entrega 5: Agenda, Mentor IA e e-mail ao recrutador.
- Sem data: pedido de acesso e login social (OAuth). Fora do escopo: cobrança e aplicativo nativo de loja.
- ESSENCIAL (acrescentado em 2026-12-22): o app é um PWA, usável no celular e instalável na tela inicial, no Android e no iPhone.
- Vaga sem nível informado aparece com a etiqueta "nível não informado" (2026-12-22).
- A busca no LinkedIn continua automática, sem login (escolha do usuário, 2026-12-22); o local onde ela roda fecha na rodada 5, porque as regras da Vercel proíbem scrapers.
- Entrega 1: cada pessoa escolhe na tela Perfil até 2 horários por dia para a busca, em hora cheia e aproximada (08h = entre 08h e 09h). Aprovado pelo usuário em 2026-12-22, pode ser revisto.
- Entrega 1 (acrescentado pelo usuário em 2026-12-22): favoritar vagas; no celular, arrastar para a direita favorita e para a esquerda descarta; botão de candidatar na lista e na vaga aberta.
- Entrega 1 (ajuste do usuário em 2026-12-22): sem botões de favoritar e descartar nos cartões da lista, eles ficam na vaga aberta; tutorial de como arrastar na primeira visita à lista.
- Entrega 1 pronta: no ar, o dono e um convidado usando por 1 semana; vagas chegam todo dia e combinam com o que cada um procura, ninguém vê dados do outro.

## Open questions
- LinkedIn: mostrar também vagas com candidatura no site da empresa, não só "Candidatura simplificada" (proposta do PM) — usuário — antes da spec da busca.
- A lista de empresas monitoradas pende para startups de fora; escolher uma seleção brasileira — Architect — antes da spec da busca.

- Notificação de vaga nova no celular (sugestão do PM: entrega 2) — usuário — antes da spec da entrega 2.

## Skipped
None
