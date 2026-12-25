# Plan APAI-16 — Nova senha, telas

Spec: `specs/001-acesso-por-convite.md` com a emenda sem e-mail (C6, C11, C13, C14, C22) · Tarefas: `plans/APAI-1-tarefas.md` (T11) · ADR: 0010 · Jira: [APAI-16](https://projectsbgg.atlassian.net/browse/APAI-16) · Branch: `feat/APAI-16-telas-nova-senha` · Base: `origin/main` **depois da APAI-15 e da APAI-30** · Só portal · `risk:high`

## Goal

Quem esqueceu a senha descobre o que fazer, abre o link que o dono mandou e cria outra. O dono gera e copia esse link em Convidados.

## Success criteria

- [ ] **C11:** "Esqueci minha senha" abre um aviso, sem formulário: "Peça um link novo para quem te convidou. Ele vale por 1 hora e uma vez só." O texto é o mesmo para qualquer pessoa, e nada é enviado à API.
- [ ] **C13:** o dono gera, vê uma vez e copia o link de um convidado liberado. Não há botão para quem está bloqueado nem para o próprio dono.
- [ ] **C6 e C14:** o link abre a tela de senha nova. Senha curta é avisada no campo. Ao salvar, a pessoa volta para Entrar com "Senha nova salva. Entre com ela."
- [ ] Link morto mostra uma tela própria.
- [ ] **C22:** o código de emergência do dono funciona na mesma tela.
- [ ] O código não fica no endereço depois de salvar, nem no aparelho, em log ou em aviso.
- [ ] Nenhuma tela promete e-mail.

## Files to read first

- `frontend/src/estado/`: `rota.ts`, `acesso.ts`, `envio.ts`, `sessao.ts`, `convidados.ts`
- `frontend/src/App.tsx`, `telas/Entrar.tsx`, `telas/Convite.tsx`, `telas/Convidados.tsx`, `componentes/Acesso.tsx`
- `frontend/testes/acesso.test.tsx`, `frontend/e2e/`, `backend/api/openapi.yaml`
- Desenhos em `docs/visuals/APAI-1/`: `criar-nova-senha`, `criar-nova-senha-erro`, `link-senha`, `convidados-link-senha`, `entrar-senha-salva`

## Decisões

1. **A emenda vence o desenho.** `pedir-nova-senha`, `pedir-nova-senha-enviado` e o e-mail ficam para a v2. Em `link-senha`, sai o botão "Pedir outro link".
2. **"Esqueci minha senha" é um estado de `Entrar.tsx`,** como o aviso de acesso bloqueado: mesmo `Aviso`, foco no título, sem endereço próprio.
3. **`#nova-senha/<código>` é reconhecido como o convite:** vale mais que a sessão, e outro link na mesma aba recomeça do zero (`key`). Código com símbolo fora do padrão abre direto a tela de link morto, sem chamar a API.
4. **A tela não confere o link ao abrir.** A API não diz de quem ele é nem se vale. Ela descobre ao salvar.
5. **Com outra conta aberta no navegador,** o formulário aparece igual. Pedir para sair antes faria a pessoa perder a sessão por causa de um link morto.
6. **Depois de salvar, nesta ordem:** apaga o código do endereço com `location.replace('#vagas')` → marca "senha salva" na memória → recarrega a sessão.
   - Sessão caiu, o normal: Entrar com o aviso.
   - Continua dentro, porque a conta aberta é outra: aviso curto "Senha nova salva. Você continua em outra conta."
   - Sem servidor nessa hora: a tela de erro de hoje, e o aviso aparece quando Entrar abrir.

   A marca fica em `estado/sessao.ts`, porque as outras lojas são zeradas quando a conta muda. Ela some ao entrar.
7. **`pedir()` recusa hoje um POST sem corpo como sucesso.** Só a troca de senha passa a aceitar 204, por uma opção explícita. Para os outros POST, a regra fica.
8. **O cartão "Convite pronto" vira um cartão de link** usado pelos dois casos, com título, texto e botão final próprios. Só um aparece por vez, e o link continua só na memória da tela.
9. **Bloquear a pessoa cujo link está na tela** tira o cartão: o link já não vale.

## Comportamento

| Situação | O que aparece |
|---|---|
| Entrar | Botão "Esqueci minha senha" abaixo de "Entrar" |
| Tocar nele | "Esqueceu a senha?", o texto aprovado e "Voltar para Entrar" |
| Abrir o link | "Crie uma nova senha", "Ao salvar, sua conta sai de todos os aparelhos. Depois é só entrar com a senha nova.", campo "Nova senha" com "8 caracteres ou mais." e "Salvar senha" |
| Senha curta | "Use 8 caracteres ou mais." no campo. Nada é enviado |
| Link morto (410) | "Este link não vale mais", "Cada link de nova senha vale por 1 hora e uma vez só. Peça um link novo para quem te convidou." e "Voltar para Entrar" |
| Sem internet ao salvar | "Sem internet. A senha não foi trocada. Tente de novo quando a conexão voltar." |
| Sem resposta ao salvar | "Não deu para confirmar. Tente de novo; se o link não valer mais, entre com a senha nova." |
| Muitas tentativas ou API ocupada (429) | O texto da API, e o botão trava pelo tempo pedido |
| Linha de convidado liberado | "Link de nova senha" e "Bloquear", com o e-mail no nome acessível |
| Linha de bloqueado / do dono | Só "Desbloquear" / nenhum botão |
| Link gerado | "Link de nova senha pronto", "Mande para (e-mail). Vale por 1 hora e uma vez só. O link só aparece agora.", "Copiar link" e "Fechar" |
| Gerar de novo para a mesma pessoa | O cartão troca de link. O anterior já não vale |
| Gerar sem internet | "Sem internet. Nenhum link foi gerado. Tente de novo quando a conexão voltar." |
| Gerar sem resposta | "Não deu para confirmar. Gere de novo para receber um link que vale." |
| Pessoa bloqueada ou removida em outra aba (409, 404) | O texto da API, e a lista recarrega |
| Toque duplo em gerar ou salvar | Um pedido só |

"Fechar" devolve o foco ao botão da linha, ou ao título "Pessoas" se a linha saiu.

## Steps

1. **Testes primeiro,** vistos falhar: cada linha da tabela e cada caminho da decisão 6. Inclua:
   - `#nova-senha/` vazio, malformado e trocado por outro link na mesma aba;
   - o código fora do endereço depois de salvar, e ausente do `localStorage` e do `sessionStorage`;
   - conta trocada em outra aba enquanto o link é gerado: o link não aparece;
   - POST com 204 aceito só na troca de senha.
2. **Um teste existente muda:** `testes/acesso.test.tsx:135` proíbe a palavra "esqueci" em Entrar. A regra agora pede o contrário. Mantenha a parte do Discord e troque a outra por um teste de que o botão existe. O PR explica o motivo; nada é apagado.
3. **Rota e chamadas:** `rota.ts`, `App.tsx` e `acesso.ts`.
4. **Telas:** aviso em `Entrar.tsx`, `telas/NovaSenha.tsx`, cartão e botão em `Convidados.tsx`.
5. **Playwright** no computador, iPhone e Android: aviso do Entrar, senha nova do começo ao fim, link morto, gerar e copiar. Sem rolagem lateral, inclusive com os dois botões na linha e um e-mail longo.
6. **Conferência com a API de verdade,** sem respostas simuladas: dono gera → convidado abre em outro navegador → troca → a sessão antiga cai → entra com a senha nova → o mesmo link está morto. Depois, o código de emergência do dono.
   - Projeto do Compose com nome próprio, portas livres e só dados de teste. **Confira o `BANCO_URL` antes de subir a API.** Nunca use 5432, 5173, 8080 nem o Neon. No fim, remova só o que criou.
7. **Documentos:** `docs/DESIGN.md` (senha esquecida e link que não vale mais) e `docs/acesso.md` (gerar o link, criar a senha, dono sem senha; sai o trecho que diz que quem esquece não consegue voltar). Copie este plano.
8. **Checks completos** em `frontend/`: `npm ci`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build` e `npm run test:e2e` (porta 4191 em diante, com `E2E_URL`).

Um PR só, sem dependência nova. **Proibido:** o mesmo do plano da APAI-15.

## Ordem

- **Depois da APAI-30:** as duas mexem em `rota.ts`, `App.tsx`, `Convite.tsx` e `sessao.ts`.
- **Pode começar com respostas simuladas** quando o contrato da APAI-15 estiver fechado. Só entra na main depois da API real e do passo 6.

## Out of scope

- Formulário para pedir link e qualquer e-mail (v2, APAI-32).
- Trocar a senha já estando dentro do app.
- Tela que explique o código de emergência. Só o README do servidor fala dele: o texto de Entrar é igual para todos.

## Risk

- **O dono que esqueceu a senha lê "peça para quem te convidou".** Foi o texto aprovado, igual para todos. O caminho dele está no `docs/acesso.md`.
- **O código fica no histórico do navegador** se a pessoa abrir o link e não salvar. Vale no máximo 1 hora; o de emergência vale até ser usado ou apagado do servidor.
- **@Designer:** o aviso do Entrar, que não tem desenho próprio, a tela de link morto sem o botão, e a linha com dois botões no celular. Os textos novos da tabela também passam por você.
- **@Security:** código fora do endereço, do aparelho e dos avisos; link só para quem gerou.
- **@Tester:** decisão 6 nos três casos e o fluxo com a API de verdade.
- **@Reviewer:** a opção do 204 não afrouxa os outros POST.
- **@Documenter:** `docs/acesso.md`.
- **Desfazer:** reverter o PR. A API continua funcionando sem estas telas, mas ninguém consegue criar senha nova pelo app.
