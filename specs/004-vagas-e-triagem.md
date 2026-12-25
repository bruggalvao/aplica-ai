# Spec 004 — Vagas, triagem e candidaturas

Status: Aprovada pelo usuário em 24/12/2026 ("aprovo tudo, continua"). Reúne o que já foi aprovado no PRD, no `docs/DESIGN.md` e nos desenhos de favoritar e arrastar.

## Why
A pessoa lê a vaga inteira no celular e decide: favoritar, descartar ou se candidatar.

## What
- Como pessoa com conta, vejo as vagas em lista e abro a descrição completa.
- Como pessoa com conta, favorito, descarto, marco "me candidatei" e "entrevista", e dou nota de 1 a 10 se quiser.

## Acceptance criteria
1. Vagas tem os filtros Novas, Todas, Favoritas e Com nota. Cada cartão mostra cargo, empresa, fonte, modalidade, cidade, nível (ou "nível não informado") e o botão "Candidatar".
2. Tocar no cartão abre a descrição inteira, sem corte. No computador, lista e vaga lado a lado; no celular, a vaga ocupa a tela com os botões fixos embaixo.
3. "Favoritar" e "Descartar" ficam na vaga aberta. Favorita ganha etiqueta e continua na lista. Descartada some e não volta. "Desfazer" fica 8 segundos.
4. No celular (até 1023px), arrastar para a direita favorita e para a esquerda descarta, a partir de 110px ou gesto rápido. Rolar tem prioridade, e gesto que começa na borda é ignorado.
5. O tutorial de arrastar aparece uma vez por aparelho, na primeira visita com vagas, só onde o gesto existe. Fecha em "Entendi", fora ou com Esc.
6. "Candidatar" abre o site da vaga em outra aba e deixa a pergunta "Você se candidatou?". "Sim" leva para Candidaturas; "Ainda não" não muda nada.
7. "Me candidatei" leva para Candidaturas. Lá há dois grupos, e "Virou entrevista" muda de grupo. Para corrigir uma marca, abrir a vaga.
8. Nota de 1 a 10, opcional; tocar de novo limpa. Vaga com nota mostra "Sua nota".
9. Marcações e notas são de cada pessoa: ninguém vê as de outra, nem o dono.
10. A candidatura guarda uma cópia da vaga e aceita qualquer fonte.
11. Sem vagas, carregando, falha e sem internet seguem os estados do `docs/DESIGN.md`.

## Edge cases
- Vaga sem descrição ou sem cidade: diz que não foi informada.
- Link da vaga que não é `http` ou `https` não abre.
- A descrição vem de fora: aparece como texto, nunca como código da página.
- Toque duplo e falha de rede não duplicam nem perdem marca; em falha, a tela volta ao estado anterior e avisa.

## API changes
Listar e ler vagas; favoritar, descartar, desfazer, dar nota e marcar candidatura. Detalhes no plano.

## Data changes
Vaga (uma para todos) e marcação por pessoa. Candidaturas reaproveitam o que já existe.

## UI
`docs/visuals/favoritar-candidatar/` (vale sobre `design-v1` na lista e na vaga aberta) e `docs/visuals/design-v1/` (candidaturas e estados).

## Out of scope
A busca que traz as vagas (próxima spec), retenção de 30 dias (vai com a busca), nota por IA, envio de candidatura, campo de busca na lista ("Buscar cargo ou empresa" aparece no desenho e fica fora da v1, decisão do usuário em 24/12/2026). Em produção não há vaga de exemplo.

## Risks and open questions
- Até a busca existir, só os testes têm vagas — PM.
