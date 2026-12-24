# Plan APAI-26 — Topo sem a busca e sem "Nova candidatura"

Spec: card APAI-26 (sem spec própria) · Branch: `feat/APAI-26-topo-sem-busca`, a partir da `origin/main` (c3cf308 ou mais nova)

## Goal
O topo mostra só onde a pessoa está e, no celular, a conta. A busca e o botão "Nova candidatura" saem da tela, e nenhuma outra função se perde.

## Success criteria
- [ ] Em 320, 360 e 1280px, no claro e no escuro: sem busca e sem "Nova candidatura" no topo, e nada rola para o lado.
- [ ] Ctrl K e Cmd K não fazem nada no app.
- [ ] No celular, o topo tem uma linha só: marca, título com resumo, conta. O botão da conta mede pelo menos 44x44 e abre o menu com o tema e Sair.
- [ ] Em 360px, o ponto do resumo fica ao lado do começo do texto em todas as telas.
- [ ] De 1024 a 1055px, o título "Candidaturas" aparece inteiro, sem nada por cima (aviso da APAI-23).
- [ ] Todas as telas continuam acessíveis pelo menu lateral, pelas abas ou pelos atalhos do Perfil.
- [ ] Todos os testes passam, inclusive os três perfis de tela (`computador`, `iphone`, `android`).
- [ ] O PR lista os testes que saíram e o motivo.

## Files to read first
- `frontend/src/componentes/Topo.tsx`: quase toda a mudança.
- `frontend/src/componentes/Busca.tsx`: sai. Só o Topo e o teste dela a usam.
- `frontend/src/componentes/resumo.ts`: textos do título e do resumo. Não precisa mudar.
- `frontend/src/componentes/MenuConta.tsx` e `ui/Avatar.tsx`.
- `frontend/src/testes/{busca,convidados,sessao}.test.tsx`, `frontend/e2e/{campos,convidados,acesso}.e2e.ts` e `frontend/e2e/api.ts`.
- `docs/DESIGN.md`: a linha 120 já manda tirar os dois itens da v1.

## Steps
1. **Testes de tela primeiro**, em `frontend/e2e/topo.e2e.ts`, usando `simular` de `./api`. Rodar e ver falhar pelo motivo certo antes de mudar o código.
   - Em 320, 360 e 1280px, no claro e no escuro (`emulateMedia`): espera o título, depois confere que não há `Buscar empresa ou tela`, que não há botão "Nova candidatura" e que a página não rola para o lado. Usar Hoje, Candidaturas e Perfil.
   - Control+K e Meta+K: o app não cancela a tecla (`defaultPrevented` falso), o foco não muda e nada abre.
   - Celular, 320 e 360px: marca, título e conta na mesma linha, sem sobreposição. Conta com pelo menos 44x44. O menu troca o tema e mostra Sair.
   - 360px, Perfil, Candidaturas e Mentor: o ponto está na altura da primeira linha do texto.
   - 320px, Hoje com um e-mail comprido de exemplo: o título não invade a conta nem cria rolagem.
   - 1024, 1040 e 1055px, Candidaturas: o título cabe na caixa dele (`scrollWidth <= clientWidth`) e `elementFromPoint` no começo, no meio e no fim do texto devolve o próprio título.
2. **`Topo.tsx`**
   - Tirar `<Busca />`, o botão "Nova candidatura" e os imports que sobrarem. Atualizar o comentário da linha 24.
   - Manter "Dados de exemplo" (só aparece em tela muito larga): ninguém pediu para tirar. A caixa em volta não pode ocupar espaço no celular.
   - Celular: tirar `flex-wrap`, `order-last` e `w-full`. O bloco do título fica entre a marca e a conta com `min-w-0 flex-1`. Do `lg` para cima, nada muda no título.
   - Título no celular: 28px, como na imagem de referência, em uma linha, com reticências se não couber. Só o "Olá, e-mail" do Hoje deve precisar disso, e o e-mail inteiro continua no menu da conta.
   - Resumo: o ponto vira `shrink-0` ao lado de um bloco `min-w-0` com o texto, que quebra dentro desse bloco. Não encurtar os textos. Manter cada parte no seu `<span>` e o "·" com `aria-hidden`.
   - Conta: passar `size-11` só no `Avatar` do topo. Não mudar o tamanho `m`, usado em outras telas.
3. **Apagar o que só servia a isso**
   - `componentes/Busca.tsx`, `componentes/icones/search.tsx` e `componentes/icones/plus.tsx`.
   - As regras `[cmdk-item]` e `[cmdk-group-heading]` do `index.css` (linhas 377 a 393).
   - A dependência, com `npm uninstall cmdk` em `frontend/`. Conferir que o `package-lock.json` só perdeu o `cmdk` e o que vinha com ele, sem atualizar outros pacotes.
   - Conferir antes de cada remoção com `git grep` que ninguém mais usa.
   - Ficam: `filtrar`, `normalizar`, `podeVer`, `irPara`, `FormularioNova.tsx`, o tipo `nova` em `estado/tela.ts` e `Modais.tsx`.
4. **Testes existentes**
   - Sai inteiro: `testes/busca.test.tsx` (5 testes). Todos conferem só a busca.
   - `testes/convidados.test.tsx`, "o dono acha a tela na lateral, nos atalhos do Perfil e na busca": tirar só as duas linhas da busca e o "e na busca" do nome. As conferências da lateral e dos atalhos ficam.
   - `testes/convidados.test.tsx`, "o convidado não acha a tela em lugar nenhum": tirar só as duas linhas da busca. As duas conferências de link ficam.
   - `e2e/campos.e2e.ts`: tirar só a constante `busca` (linha 25) e o uso dela (linha 34). "Sua pergunta", os filtros e os campos do Perfil continuam conferidos. O `searchbox` de `abrirFiltros` é o campo de Candidaturas e fica.
   - O teste "nova candidatura pede os campos" fica como está.
   - Nenhum outro teste pode sair, ser pulado ou afrouxado.
5. **Conferir** em `frontend/`: `npm ci`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build` e `npm run test:e2e`. Se a 4180 estiver ocupada, usar outra porta a partir da 4191 com `E2E_URL` (o Safari simulado recusa a 4190).
6. **PR**: copiar este plano para `plans/APAI-26.md`, listar os testes que saíram ou mudaram e anexar imagens em 320, 360, 1040 e 1280px, no claro e no escuro, só com dados de exemplo.

## Para o Designer confirmar na revisão
O `docs/DESIGN.md` (linha 45) diz título de 32px no celular, mas a imagem que o usuário preferiu usa cerca de 28px. O plano segue a imagem. O `DESIGN.md` só muda com aprovação do usuário: não editar neste PR, só registrar a diferença nele.

Referências: `sem-busca-celular.png` e `sem-busca-computador.png`, em `aplicaai-rascunhos/telas` na pasta compartilhada dos agentes. Não vão para o repositório.

## Out of scope
- O campo "Empresa ou cargo" dentro de Candidaturas.
- Esconder outras telas, mudar o menu lateral, as abas ou os textos do resumo.
- Apagar o formulário de nova candidatura.
- API, banco, `.github/`, comandos e configuração de testes.

## Proibido
- Publicar, enviar direto na main, `force-push`, desligar a proteção da main.
- Trocar o branch ou atualizar `C:\personal-projects\aplica-ai`, apagar arquivos soltos de lá ou subir o Docker dela. Trabalhar em um clone ou worktree separado.
- Mexer em `C:\personal-projects\FastApply`, no repositório `lucasmarujo/FastApply` ou em containers e volumes `fastapply-*`.
- Usar as portas 5432, 8080 e 5173. Tocar no Neon. Este card não precisa da API nem do banco: os testes simulam as respostas.
- Commitar ou mostrar `.env`, `apply_automation/dados/`, segredo ou dado pessoal. O repositório é público.

## Risk
low. Só o portal muda, sem banco, conta, senha, infra ou configuração de testes. A única dependência mexida é uma que sai.
