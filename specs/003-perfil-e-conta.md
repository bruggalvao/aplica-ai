# Spec 003 — Perfil e conta

Status: Aprovada pelo usuário em 24/12/2026 ("aprovo tudo, continua"), com a lista de cargos do item 1.

## Why
A busca precisa saber o que cada pessoa procura, e hoje o Perfil fica só no aparelho. A pessoa também precisa poder apagar tudo.

## What
- Como pessoa com conta, digo cargos, nível, cidade e modalidade, para receber vagas que combinam.
- Como pessoa com conta, escolho até 2 horários de busca por dia.
- Como pessoa convidada, excluo minha conta e meus dados somem na hora.

## Acceptance criteria
1. Cargos: várias escolhas de uma lista pronta (desenvolvimento, dados, gestão e liderança; por exemplo ML Engineer, Engenheiro de Dados, Cientista de Dados, Gerente de Projetos, Tech Lead, Líder de Time, Diretor), e "Adicionar cargo" para escrever outro. Cada cargo da lista guarda os nomes parecidos que a busca procura (ML Engineer também procura "Machine Learning Engineer" e "Engenheiro de Machine Learning"). O cargo escrito à mão vale só para quem escreveu e é procurado como foi escrito. Na v1 não há tela para administrar a lista.
2. Nível: júnior, pleno e sênior, um ou mais.
3. Modalidade: remoto, híbrido e presencial, uma ou mais. "Aceito vaga remota de outros países" é uma opção à parte.
4. Cidade: obrigatória só quando híbrido ou presencial está marcado.
5. Salvar exige pelo menos um cargo, um nível e uma modalidade, e diz o que falta.
6. O que foi salvo aparece igual em outro aparelho da mesma conta. Ninguém lê nem muda o perfil de outra pessoa, nem o dono.
7. Horários: até 2 por dia, em hora cheia (padrão 08h e 18h), com "A busca começa perto do horário escolhido." Enquanto a busca não existir, a tela diz que ela ainda não está ligada.
8. O Perfil não pede currículo, CPF ou telefone, e o que estava guardado só no aparelho é apagado.
9. Conta: mostra o e-mail e tem Sair, Aparência (padrão: igual ao aparelho) e a entrada para instalar (spec 002).
10. "Excluir minha conta" pede confirmação dizendo o que some **e a senha atual** (decisão do usuário em 25/12/2026, para uma sessão esquecida aberta não apagar a conta). Senha errada não apaga nada, mostra o erro no campo e não sai da conta. Depois de 10 erros, somados aos de Entrar, espera 15 minutos. Confirmada, apaga conta, perfil, vagas recebidas, marcações, notas, candidaturas, entrevistas, sessões, convites, pedidos de senha e erros de login, e volta para Entrar. O e-mail só entra de novo com convite novo.
11. O dono não consegue se excluir, nem direto pela API: a tela explica o motivo.

## Edge cases
- Sem internet: avisa e não diz que salvou.
- Cargo repetido ou só com espaços não entra. Limites de tamanho e quantidade: Architect.
- Pessoa bloqueada não salva nem exclui (não tem sessão).
- Toque duplo não grava nem exclui duas vezes.

## API changes
Ler e salvar o próprio perfil; excluir a própria conta. Detalhes no plano e em `backend/api/openapi.yaml`.

## Data changes
Perfil e horários por conta. Excluir conta apaga tudo que é da pessoa.

## UI
`docs/visuals/design-v1/perfil.html` e a seção "Excluir minha conta" do `docs/DESIGN.md`.

## Out of scope
A busca em si, trocar e-mail ou senha com a sessão aberta, passar o papel de dono, currículo.

## Risks and open questions
- Decidido pelo usuário em 24/12/2026: campos obrigatórios (itens 4 e 5), o dono não poder se excluir (item 11) e a lista de cargos (item 1).
- Decidido pelo usuário em 25/12/2026: pedir a senha atual para excluir a conta (item 10).
- Mais nomes por cargo significam mais buscas, e o LinkedIn limita quem busca demais: a spec da busca precisa de um limite.
