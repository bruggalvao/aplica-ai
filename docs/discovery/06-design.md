# Discovery 06 — Direção de design

Lead: Designer · Date: 2026-12-22 · Status: Confirmed by user (2026-12-22)

## Decisions
Já decidido pelo usuário:
- Manter a identidade visual atual por enquanto, com o nome AplicaAi.
- Telas da v1: Vagas, Candidaturas, Perfil e Convidados. Instalável no Android e no iPhone.

Aprovado pelo usuário em 2026-12-22, detalhado em `docs/DESIGN.md`:
- Amarelo só na ação principal; o cartão da próxima busca fica neutro.
- Texto colorido mais escuro no tema claro; as cores da marca não mudam.
- Vagas em lista; tocar abre a descrição completa, em tela cheia no celular e ao lado no computador.
- Candidaturas em dois grupos, com botão para mudar de grupo.
- "Entrevista" sai da vaga aberta; marca-se em Candidaturas, em "Virou entrevista".
- Convidados aparece só para o dono.
- O tema claro ou escuro segue o aparelho, com troca no Perfil.

Mudança pedida e aprovada pelo usuário em 2026-12-22 (telas em `docs/visuals/favoritar-candidatar/`):
- Na lista, arrastar para a direita favorita e para a esquerda descarta, com "Desfazer" e tutorial na primeira visita (só no celular). O cartão só tem "Candidatar"; favoritar e descartar são botões na vaga aberta. Depois de "Candidatar", o app pergunta se a pessoa se candidatou.

## Open questions
- Testar em iPhone e Android de verdade, inclusive o gesto — Designer — quando a primeira tela estiver pronta.

## Skipped
None
