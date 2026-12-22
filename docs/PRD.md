# PRD — AplicaAi

Status: Approved (2026-12-22, by user) · Escopo alterado a pedido do usuário em 2026-12-22: favoritar, swipe e botão "Candidatar".

Fontes: `docs/discovery/01` a `05`.

## Problem
Procurar emprego é repetitivo, e automatizar a busca hoje depende de deixar o próprio PC ligado.

## Users
| Persona | Goal | Key need |
|---|---|---|
| Dono | Mais candidaturas virando entrevista | Decidir quem entra |
| Convidado (até ~10) | Mais candidaturas virando entrevista | Receber no celular vagas que combinam com o que procura |

## Goals and success metrics
- V1 pronta → no ar, com o dono e um convidado usando por 1 semana → vagas chegam todo dia, combinam com o perfil de cada um e ninguém vê dados do outro.
- Objetivo maior: mais candidaturas virando entrevista (sem meta numérica definida).

## Scope (V1)
Must have:
- **Acesso:** convite por link; e-mail e senha; recuperação de senha por e-mail, com link manual do dono como reserva; o dono bloqueia; aviso de privacidade curto no cadastro.
- **Perfil:** cargos, nível, cidade, remoto/híbrido/presencial, opção de remoto em outros países.
- **Busca:** automática, até 2 horários por dia escolhidos pela pessoa, em hora cheia e aproximada. LinkedIn, Gupy e sites de vagas das empresas, sem login.
- **Vagas:** tecnologia (desenvolvimento, dados, gestão e liderança), júnior, pleno e sênior, no Brasil e no exterior. Sem nível informado, leva a etiqueta "nível não informado".
- **Triagem:** ler os detalhes na tela, favoritar, descartar (com desfazer), marcar "me candidatei" ou "entrevista" e, se quiser, dar nota de 1 a 10. No celular, arrastar para a direita favorita e para a esquerda descarta, com um tutorial na primeira visita; os botões de favoritar e descartar ficam só na vaga aberta, não nos cartões da lista. Botão "Candidatar" na lista e na vaga aberta: abre o site da vaga e pergunta se a pessoa se candidatou. O app não envia a candidatura.
- **Telas:** Vagas, Candidaturas, Perfil e Convidados; o resto fica escondido. Nome AplicaAi, visual atual, sem Discord.
- **Celular:** PWA instalável no Android e no iPhone.
- **Conta:** "Excluir minha conta" apaga tudo na hora.
- **Falha na busca:** fica registrada e o dono recebe um e-mail.

Depois da V1:

| Entrega | O que entra |
|---|---|
| 2 | Agentes (Muse, Claude) com chave pessoal e tutorial; telas Hoje e Análises |
| 3 | Currículo (PDF) e currículo adaptado à vaga |
| 4 | Envio automático de candidatura e Integrações |
| 5 | Agenda, Mentor IA e e-mail ao recrutador |
| Sem data | Pedido de acesso; login social (OAuth) |

## Non-goals
Nota por IA, currículo, CPF, telefone, importar ou exportar dados (todos fora da V1). Cobrança e aplicativo de loja (fora do produto).

## Core flows
1. **Entrar:** o dono gera o link → a pessoa cria a conta e lê o aviso de privacidade → preenche o perfil.
2. **Buscar:** chega o horário escolhido → o app busca nas fontes → as vagas novas aparecem em Vagas.
3. **Triar:** na lista, favorita ou descarta → abre a vaga e lê → "Candidatar" → se candidata no site → confirma → acompanha em Candidaturas.
4. **Recuperar senha:** pede → recebe o link por e-mail (ou do dono) → cria a nova senha.
5. **Administrar:** o dono vê e-mail e situação de cada convidado → bloqueia se quiser.
6. **Sair:** "Excluir minha conta" → os dados são apagados.

## Constraints
- **Custo:** R$ 0, só planos grátis, sem domínio próprio. Sem prazo.
- **Modelo:** open source (MIT), sem cobrança. Projeto novo, não um fork. A Vercel grátis só permite uso pessoal e não comercial.
- **Privacidade:** cada pessoa vê só o que é dela; o dono vê dos convidados só o e-mail e se estão bloqueados; senha guardada como hash.
- **Retenção:** vaga sem marcação nem nota sai em 30 dias; candidaturas, entrevistas, avaliadas e favoritas ficam; descartadas somem e não voltam.
- **LinkedIn:** os termos proíbem coleta automática. O usuário conhece o risco e manteve a busca. Nada de burlar bloqueios.
- **Publicação:** nada vai ao ar sem o OK do dono, e antes tudo precisa apontar para a infra nova.
- **Testes:** no PC por enquanto; GitHub Actions quando a conta for desbloqueada.

## Open questions
- Mostrar também vagas do LinkedIn com candidatura no site da empresa, além de "Candidatura simplificada" (proposta do PM: sim) — usuário — antes da spec da busca.
- Trocar parte das empresas monitoradas (hoje pendem para startups de fora) por brasileiras — Architect — antes da spec da busca.
- Rodar a busca 1x por dia, por 5 dias, no Render, para ver se o LinkedIn bloqueia — usuário — antes de construir a busca.
- API em Go e envio de e-mail na Vercel, ainda não testados — Architect — antes da primeira publicação.
- Ferramenta de teste de telas (proposta do Architect: Playwright) — usuário — antes da primeira tarefa de tela.
- Travar a publicação quando um teste falhar — Architect — quando o GitHub for desbloqueado.
- Notificação de vaga nova no celular (proposta do PM: entrega 2) — usuário — antes da spec da entrega 2.
- O que o Muse aceita conectar — Architect — antes do tutorial de agentes.

## Decisions
- [0001 Portal em React, PWA, na Vercel](../adrs/0001-portal-react-pwa.md)
- [0002 API em Go na Vercel](../adrs/0002-api-go-na-vercel.md)
- [0003 Banco no Neon](../adrs/0003-banco-postgres-neon.md)
- [0004 Robô em Node no Render](../adrs/0004-robo-node-no-render.md)
- [0005 Agendamento da busca](../adrs/0005-agendamento-da-busca.md)
- [0006 Login com e-mail e senha](../adrs/0006-login-email-senha.md)
- [0007 E-mail pelo Gmail](../adrs/0007-email-gmail-smtp.md)
- [0008 Testes no PC, GitHub depois](../adrs/0008-testes-locais-depois-github.md)
