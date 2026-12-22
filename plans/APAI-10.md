# Plan APAI-10 — Telas: entrar e criar conta

Spec: `specs/001-acesso-por-convite.md` · Quebra: T5 em `plans/APAI-1-tarefas.md` · Branch: `feat/APAI-10-telas-entrar`, a partir de `origin/main` (74b1df2)

## Goal
A pessoa abre o link do convite, cria a conta e cai no Perfil; depois entra com e-mail e senha. Nenhuma tela oferece nem cita o Discord.

## Success criteria
- [ ] **C2:** convite válido mostra o e-mail travado e o aviso "Seus dados" antes do botão. Ao criar, a pessoa já está dentro, em `#perfil`.
- [ ] **C3:** link morto mostra a tela "Este convite não vale mais", ao abrir e também se ele morrer entre abrir e criar.
- [ ] **C6:** senha com menos de 8 caracteres mostra "Use 8 caracteres ou mais." no campo e não envia nada.
- [ ] **C7:** "E-mail ou senha incorretos.", igual para e-mail sem conta e senha errada.
- [ ] **C8:** na espera, mostra a mensagem da API e trava o botão pelo tempo do `Retry-After`.
- [ ] **C10:** "Sair" volta para Entrar.
- [ ] **C20 (tela):** o link do dono usa a mesma tela, com os textos de `criar-conta-dono.html`.
- [ ] Com outra conta aberta, oferece "Sair e abrir o convite". Sem internet, avisa, não envia e mantém o que foi digitado.
- [ ] Os botões travam enquanto enviam: dois toques fazem um pedido só.
- [ ] O código do convite e a senha nunca vão para endereço de pedido, `localStorage`, `sessionStorage` ou console.
- [ ] `git grep -i discord -- frontend/src frontend/index.html` não acha nada. Em `frontend/vite.config.ts`, o comentário fica até a APAI-11.
- [ ] `@tanstack/react-virtual` em 3.15.4, em commit separado.
- [ ] README avisa da porta 8080 no `npm run dev`. Guias que falam da entrada estão atualizados.
- [ ] Testes escritos antes do código e passando.

## Files to read first
- `docs/visuals/APAI-1/`: `entrar`, `entrar-erro`, `entrar-espera`, `criar-conta`, `criar-conta-dono`, `criar-conta-erro`, `criar-conta-sem-internet`, `convite-outra-conta`, `link-convite` (`.html`), `estilo.css` e os PNGs. **Os textos saem daí, sem mudar.** Classes `.acesso` em `docs/visuals/design-v1/estilo.css`.
- `docs/DESIGN.md`: tokens, Campo, Botão, Accessibility.
- `frontend/src/`: `App.tsx`, `main.tsx`, `estado/sessao.ts`, `estado/rota.ts`, `telas/Entrar.tsx`, `componentes/MenuConta.tsx`, `componentes/Barra.tsx` (`Conta`), `componentes/ui/Campo.tsx`, `componentes/ui/Botao.tsx`, `index.css`.
- Testes: `testes/sessao.test.tsx`, `testes/ui.test.tsx`, `e2e/inicio.e2e.ts`.
- `backend/api/openapi.yaml`: `/v1/invites/check`, `/v1/accounts`, `/v1/auth/login`, `Conta`, `Problema`, `LimiteDoLogin`, `LimiteDoConvite`.

## Contrato (já existe, a API não muda)
| Pedido | Corpo | Sucesso | Respostas que a tela trata |
|---|---|---|---|
| `POST /v1/invites/check` | `{ convite }` | 200 `{ email, primeiro_acesso }` | 410, 429 |
| `POST /v1/accounts` | `{ convite, senha }` | 201 `Conta` + cookie | 410, 422 `campos`, 429 |
| `POST /v1/auth/login` | `{ email, senha }` | 200 `Conta` + cookie | 401, 422 `campos`, 429 |

O tipo `Conta` ganha `email: string | null` e `dono: boolean`.

## Regras
**Link do convite**
- O link é `#convite/<código>`. A leitura é própria (`useConvite`), porque `useRota` devolve `hoje` para o que não conhece. Quem decide é o `App`, **antes** de escolher Portal ou Entrar, com ou sem sessão.
- Só chama a API se o código tiver apenas letras sem acento, números, `-` e `_`. Vazio ou com outra coisa: tela de link morto, sem pedido.
- O código fica no endereço até a pessoa terminar, para recarregar a página funcionar. Sai ao criar a conta, em "Já tenho conta" e em "Continuar na minha conta".
- Para tirar, use `location.replace('#perfil')` (ou `'#hoje'`): troca a entrada do histórico e avisa quem escuta. `history.replaceState` não dispara `hashchange`.
- **Ordem ao criar:** primeiro troca o endereço, depois põe a conta na sessão. Ao contrário, a tela "outra conta" pisca.
- Outro link aberto na mesma aba recomeça do zero (`key` com o código).

**O que a tela do convite mostra** (espera a sessão e a conferência do convite)

| Situação | Tela |
|---|---|
| Uma das duas ainda carregando | "Carregando..." (`role="status"`) |
| Convite responde 410 | Link morto, mesmo com conta aberta |
| Sessão ou convite sem resposta, 429 ou 5xx | Mensagem e "Tentar de novo", que refaz só o que falhou |
| Convite vale, com conta aberta | Outra conta: mostra `conta.email ?? conta.nome` e o e-mail do convite |
| Convite vale, sem conta aberta | Criar conta. Com `primeiro_acesso`, textos do dono e sem "Seus dados", como na tela aprovada |

- "Sair e abrir o convite" usa `sair()` e segue na mesma tela, sem conferir de novo. Se falhar, o aviso aparece na própria tela.
- "Já tenho conta" tira o código do endereço e chama `carregar()`. Se a conta foi criada e só a resposta se perdeu, a pessoa já entra.

**Erros (iguais em Entrar e Criar conta)**
- O texto da API só aparece em 401, 429 e nos `campos` do 422. Em qualquer outro erro: "Algo deu errado. Tente de novo em instantes." (o 403 da API ainda fala em FastApply.)
- **Senha curta:** a tela confere antes, contando caracteres com `[...senha].length`, porque o texto aprovado é diferente do da API. As outras regras de senha e e-mail ficam só na API.
- **Sem internet:** se `navigator.onLine` for falso, não envia. Em Criar conta, usa o texto aprovado. Em Entrar: "Sem internet. Tente de novo quando a conexão voltar."
- **Enviou e não teve resposta** (rede ou 10 segundos): não diga que a conta não foi criada, porque ela pode ter sido. Em Criar conta: "Não deu para confirmar. Tente de novo; se o convite não valer mais, entre com a senha que você criou." Em Entrar: "Não deu para falar com o servidor. Tente de novo."
- **429:** trava o botão pelo `Retry-After`, seja 1 ou 900, e a mensagem fica até o próximo envio. Sem cabeçalho válido, não trava. Em Entrar, mudar o e-mail destrava, porque o bloqueio é por e-mail.
- `<form noValidate>`: as mensagens são as do app, não as do navegador. O que foi digitado continua em todos os erros.

**Campos**
- E-mail com `autocomplete="username"`, para o gerenciador de senhas ligar os dois; senha com `current-password` em Entrar e `new-password` em Criar conta. A senha vai como foi digitada, sem tirar espaços.
- "Mostrar" troca para "Ocultar", tem `type="button"` e 44 de altura. O rótulo de leitor de tela acompanha.
- Campos usam texto 16.

**Diferenças de propósito em relação à tela aprovada**
- **"Esqueci minha senha" não entra agora.** A API e a tela dela são a APAI-15 e a APAI-16; um link que não funciona seria promessa falsa. Diga isso no PR.
- O botão de tema que já existe em Entrar continua.

## Steps
1. **Commit separado, primeiro:** em `frontend/`, `npm install @tanstack/react-virtual@^3.15.4`. Só mudam `package.json` e `package-lock.json`, e o diff bate com `gh pr diff 1` (também sobe `@tanstack/virtual-core` para 3.22.2). Outra linha do lock mudou: desfaça e ache a causa. Mensagem: `build(deps): bump @tanstack/react-virtual to 3.15.4 APAI-10`.
2. **Pedidos:** testes, depois `src/estado/acesso.ts` com `conferirConvite`, `criarConta` e `entrar`. Uma função só faz o `POST` JSON, com limite de 10 segundos, e devolve sucesso, recusa (`status`, `detail`, `campos`, segundos de espera) ou sem resposta. Resposta que não é JSON não quebra a tela.
3. **Sessão:** `Conta` com os campos novos, `definirConta(conta)` e `sair(): Promise<boolean>`. O aviso "Não deu para sair" passa para o `MenuConta`, porque `Avisos` só existe dentro do `Portal`. O teste atual desse aviso continua igual. Sai `ENDERECO_DE_ENTRADA`.
4. **Peças:**
   - `Campo`: `dica`, e-mail travado (fundo da tela, cadeado) e `CampoSenha`. Erro no lugar da dica, ligado por `aria-describedby`.
   - `index.css`: tokens `texto-erro`, `texto-ciano` e `foco`, com os valores de `docs/DESIGN.md`. Use nas telas novas e no erro do `Campo`. Não troque no resto do portal.
   - `componentes/Acesso.tsx`: moldura das telas (marca, nome "AplicaAi"), com chamada ao lado ou em uma coluna.
5. **Entrar:** reescreva `telas/Entrar.tsx` pela tela aprovada. Saem o Discord, os `MOTIVOS` de `?erro_login=`, a lista de promessas e o rodapé. "Não deu para falar com o servidor" com "Tentar de novo" continua.
6. **Convite:** `useConvite` em `estado/rota.ts`, `telas/Convite.tsx` com a tabela acima e a escolha no `App`.
7. **Menu da conta:** sai "no Discord". Em `usePessoa`, `usuario` vem nulo quando é igual ao `nome` (conta por e-mail), para o e-mail não aparecer duas vezes no menu e na lateral.
8. **Guias:**
   - `README.md`: "O que já existe", "O que ainda vem" e os passos de "Tudo com Docker". Agora se entra criando a conta do dono: `DONO_EMAIL` e `DONO_CODIGO` no `.env`, subir, abrir `http://localhost:5173/#convite/<código>`.
   - `README.md`, em "Ligado junto com o FastApply", item novo: **Portal fora do Docker:** `npm run dev` manda os pedidos para a porta 8080. Com os dois ligados, essa é a API do FastApply. Antes de rodar, aponte para a do AplicaAi: `API_PROXY_ALVO=http://localhost:8081 npm run dev` (PowerShell: `$env:API_PROXY_ALVO='http://localhost:8081'; npm run dev`).
   - `backend/README.md`: abertura e "Primeiro acesso", que hoje dizem que a tela chega na APAI-10. As partes do Discord na API ficam para a APAI-11.
9. **Teste com a API real** (abaixo) e PR com imagens das telas em celular e computador, claro e escuro, só com dados de exemplo.

## Testes
**Vitest** (`fetch` simulado, como em `sessao.test.tsx`)
- Todas as linhas da tabela de situações e todas as regras de erro, inclusive 429 com 1 e com 900 (relógio falso), 502 em HTML e `campos` do 422.
- Criar conta: um pedido só com dois toques; código no corpo e nunca na URL; endereço termina em `#perfil`; "outra conta" não aparece em nenhum momento; `localStorage` e `sessionStorage` sem código nem senha.
- Código inválido no link não chama a API. Trocar de link na mesma aba confere o novo.
- 410 em criar conta, e depois "Já tenho conta" com sessão aberta entra no portal.
- `Sair` com falha: aviso no portal pelo menu e aviso na tela pelo convite.
- Menu com conta por e-mail mostra o e-mail uma vez.

**Testes atuais que mudam em `sessao.test.tsx`:** os que esperam o link do Discord passam a esperar o formulário de Entrar, com as mesmas outras conferências. O dos motivos de `?erro_login=` sai, porque o comportamento sai; no lugar entram os erros do login novo. Liste cada um no PR com o motivo. Nenhum outro teste perde conferência.

**Playwright** (`e2e/acesso.e2e.ts`)
- Caminhos: convite até o Perfil; link morto; outra conta; entrar com erro e depois certo; sair; sem internet (`context.setOffline(true)` depois de abrir). Convite e Entrar também em tela de celular.
- **Antes de tudo, registre uma rota que recusa qualquer `/v1/**` não simulado** e faça o teste falhar se ela for usada. Sem isso, o Vite do teste repassa o pedido para a porta 8080, que neste computador é a API do FastApply. Aplique também em `inicio.e2e.ts`.

**Uma vez com a API real, contada no PR:** projeto Docker, banco e portas próprios (nada de 5173, 8080, 5432 nem `fastapply-*`), navegador limpo, porque o cookie não separa portas. Confira: primeiro acesso do dono, sair, entrar, senha errada, 10 erros e espera, e um convite comum (linha em `invite` do banco de teste, com o hash do código; a API de convites é a APAI-12). E-mails de exemplo. Apague só o que você criou.

**Comandos:** os do portal em `AGENTS.md`, todos, mais `npm ci` do zero depois do passo 1.

## Out of scope
- Qualquer arquivo Go, rota, `openapi.yaml`, configuração, compose ou migração. Tirar o Discord da API é a APAI-11.
- "Esqueci minha senha" (APAI-16), tela de bloqueado (APAI-14), Convidados (APAI-13).
- Nome FastApply no resto do portal, título da aba, ícones e chaves do `localStorage`. As telas de acesso já saem com "AplicaAi".
- Perfil novo: a pessoa cai no Perfil que existe hoje.
- Juntar o PR #1 do Dependabot. Quando este entrar na `main`, o #1 fica sem conteúdo: o Merger confere se fechou sozinho e, se não, fecha.

## Risk
**high** (login, senha e dado pessoal).

Para `@Security`: por onde passa o código do convite (fica no endereço até a conta ser criada, nunca em pedido, armazenamento ou console); senha só na memória da tela; textos da API mostrados como texto, nunca como HTML; mensagem igual para e-mail com e sem conta; troca de conta só depois de sair; versão nova da biblioteca com o mesmo `integrity` do npm.

**Volta atrás:** reverter o PR. Não há mudança no banco. Enquanto a APAI-11 não entra, a rota do Discord ainda funciona na API, mas nenhuma tela leva a ela.
