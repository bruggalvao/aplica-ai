# Spec 001 — Acesso por convite

Status: Approved (2026-12-22, by user) · Epic: APAI-1 · Emendada em 2026-12-24: [v1 sem envio de e-mail](001-emenda-sem-email.md)

## Why
Hoje só entra quem é membro de uma comunidade no Discord. O dono precisa decidir quem entra, com e-mail e senha.

## What
- Como dono, gero um convite para um e-mail e copio o link, para escolher quem entra.
- Como dono, vejo convidados e convites pendentes, cancelo convite, bloqueio e desbloqueio.
- Como convidado, crio minha conta pelo link, lendo antes o aviso de privacidade.
- Como pessoa com conta, entro, saio e recupero minha senha.

## Acceptance criteria
**Convite**
1. Dado o dono em Convidados, quando informa um e-mail e gera o convite, então vê o link uma única vez, com "Copiar link".
2. Dado um convite válido, quando a pessoa abre o link, então vê o e-mail preenchido (sem poder trocar) e o aviso de privacidade; ao criar a senha, fica logada e vai para o Perfil.
3. Dado um convite usado, cancelado, substituído ou com mais de 24 horas, quando é aberto, então a tela diz que o link não vale mais e nenhuma conta é criada.
4. Dado um convite pendente, quando o dono gera outro para o mesmo e-mail, então o anterior deixa de valer.
5. Dado um e-mail que já tem conta, quando o dono tenta convidar, então o app avisa e não gera link.

**Entrar e sair**

6. Dada uma senha com menos de 8 caracteres, quando a pessoa tenta salvar, então o app recusa e diz o mínimo. Símbolos não são obrigatórios.
7. Dado e-mail ou senha errados, quando tenta entrar, então a mensagem é a mesma nos dois casos.
8. Dadas 10 tentativas erradas em 15 minutos, quando tenta de novo, então espera 15 minutos.
9. Dada uma pessoa logada, quando passa 30 dias sem usar o app, então precisa entrar de novo; cada uso renova o prazo.
10. Dado "Sair", então a sessão daquele aparelho acaba.

**Recuperar senha**

11. Dada uma pessoa que toca em "Esqueci minha senha", então não há formulário: a tela diz "Peça um link novo para quem te convidou. Ele vale por 1 hora e uma vez só." O texto é o mesmo para qualquer pessoa.
12. (v2) Dada uma conta que existe e não está bloqueada, então chega um e-mail com link que vale 1 hora e uma vez só.
13. Dado um convidado sem a senha, quando o dono gera o link em Convidados, então pode copiá-lo e mandar. O link vale 1 hora e uma vez só, e um novo acaba com o anterior. Pessoa bloqueada não recebe link, e bloquear apaga o que existia.
14. Dada a senha nova salva, então todas as sessões abertas acabam.

**Bloqueio e dono**

15. Dado um bloqueio, então a pessoa perde o acesso na ação seguinte e a busca automática dela para; os dados ficam.
16. Dada uma pessoa bloqueada com a senha certa, quando tenta entrar, então vê que o acesso está bloqueado.
17. Dado um desbloqueio, então ela entra com a mesma senha e a busca volta.
18. Dado o dono, então não consegue bloquear a si mesmo.
19. Dado um convidado, então não vê Convidados e a API recusa as ações do dono.
20. Dado o app recém-instalado, então só o e-mail de dono, definido na configuração do servidor, cria a primeira conta sem convite, por um link com um código secreto que também fica na configuração. Criada a conta, o código deixa de valer.
21. Dada a entrega pronta, então não há entrada nem menção ao Discord nas telas.
22. Dado o dono sem a senha, quando usa o código secreto de emergência guardado na configuração do servidor, então cria uma senha nova. Cada código funciona uma vez. Sem o código configurado, esse caminho não existe.

## Edge cases
- Maiúsculas e espaços não mudam o e-mail.
- Toque duplo em "Criar conta" ou em "Gerar convite" não cria dois.
- Convite aberto com outra conta logada: o app pede para sair antes.
- (v2) E-mail de recuperação falha ao enviar: a falha fica registrada e o dono usa o link manual.
- Sem internet: nada é salvo e a tela avisa.

## API changes
Convite, criar conta, entrar, sair, nova senha pelo link (na v1 não há rota para pedir o link) e gestão de convidados; saem as rotas do Discord. Desenho com o Architect, contrato em `backend/api/openapi.yaml`.

## Data changes
Conta passa a ter e-mail, hash da senha, marca de dono e bloqueio, sem `discord_id`. Entram convites e links de nova senha. Desenho: `docs/visuals/APAI-1/`.

## UI
- Já desenhadas em `docs/visuals/design-v1/`: Entrar, Criar conta, Convidados.
- Novas, em `docs/visuals/APAI-1/`: pedir nova senha (na v1, só o aviso de pedir o link a quem convidou), criar nova senha, link que não vale mais, acesso bloqueado. Criar conta e Convidados de lá valem sobre as de `design-v1`.
- Telas e desenho de banco aprovados pelo usuário em 2026-12-22.
- A frase "Você pode apagar tudo no Perfil" fica em Criar conta; gente de fora só é convidada quando excluir conta estiver funcionando.

## Out of scope
Excluir conta e passar o papel de dono (spec do Perfil), trocar senha estando logado (usa-se o link do dono; o dono usa o código de emergência), lista de aparelhos conectados, pedido de acesso, login social.

## Delivery notes
- Critérios 15 e 17: a parte da busca automática parar e voltar é testada na spec da busca.
- Tarefas: `plans/APAI-1-tarefas.md`. Teste de telas com Playwright, autorizado pelo usuário em 2026-12-22.

## Risks and open questions
- (v2) Envio de e-mail a partir da Vercel não foi testado — Architect.
- (v2) Falta criar o Gmail do projeto, antes de testar o envio — usuário.
- Instalar o Go 1.27.5 e abrir o Docker Desktop, antes de programar a API — usuário.
- O link manual de senha permite ao dono entrar na conta do convidado se ele mesmo usar o link — Security.
- Quem tiver o código de emergência antes do uso toma a conta do dono. Ele fica desligado por padrão, funciona uma vez e sai da configuração logo depois — Security.
