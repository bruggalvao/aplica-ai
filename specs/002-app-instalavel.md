# Spec 002 — App instalável e telas da v1

Status: Rascunho do PM (24/12/2026). Escrita com a permissão do usuário para avançar de madrugada; aguarda a revisão dele. Só reúne o que já foi aprovado no PRD e no `docs/DESIGN.md`.

## Why
O AplicaAi precisa ser usado no celular como um app (essencial), e a v1 só mostra o que funciona.

## What
- Como pessoa com conta, vejo só Vagas, Candidaturas e Perfil (o dono também vê Convidados), para não topar com tela que não faz nada.
- Como pessoa no celular, instalo o AplicaAi na tela inicial, no Android e no iPhone, e abro como app.

## Acceptance criteria
1. O nome AplicaAi aparece no título da aba, no logo, no manifesto e nas telas. Nenhum texto visível diz FastApply ou Discord. O crédito no `LICENSE` fica.
2. Menu e abas têm Vagas, Candidaturas e Perfil; Convidados só para o dono. Hoje, Agenda, Análises, Mentor e Integrações não aparecem, e o endereço delas leva a Vagas.
3. Depois de entrar, a primeira tela é Vagas. Enquanto a spec 004 não chega, Vagas diz "Ainda não há vagas." e leva ao Perfil.
4. Nada promete envio automático, nota ATS, robô ou cadastro manual de candidatura.
5. No Android (Chrome), o Perfil tem o botão "Instalar". No iPhone (Safari), o mesmo lugar mostra o passo a passo. Aberto como app, o convite para instalar some.
6. O app instalado abre em tela cheia, com nome, ícone e cores do AplicaAi (ícone cheio no iPhone e versão "maskable" no Android) e respeita a área segura do iPhone.
7. Sem internet, aparece a tela própria com "Tentar de novo". Nenhum dado da conta fica guardado pelo app para uso sem internet: só arquivos do próprio app.
8. Uma versão nova do app substitui a antiga sem a pessoa precisar reinstalar.
9. As fontes vêm do próprio app, não do Google.

## Edge cases
- Navegador que não deixa instalar: o botão não aparece; fica o passo a passo ou nada.
- Convite e nova senha continuam abrindo pelo link, com o app instalado ou não.
- Sair ou trocar de conta não deixa dado da conta anterior em cache.

## API changes
Nenhuma.

## Data changes
Nenhuma.

## UI
`docs/visuals/design-v1/` (instalar, perfil, estado-sem-internet, estado-vazio) e `docs/DESIGN.md`.

## Out of scope
Notificações, loja de aplicativos, publicação. Teste em iPhone e Android de verdade (precisa do endereço publicado).

## Risks and open questions
- Instalação só dá para conferir de verdade depois de publicar com HTTPS — PM.
- Nada de publicar nesta spec.
