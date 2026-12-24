# Plan APAI-30 — Telas da v1 e nome AplicaAi

Spec: `specs/002-app-instalavel.md` (critérios 1 a 4) · Jira: [APAI-30](https://projectsbgg.atlassian.net/browse/APAI-30) · Branch: `feat/APAI-30-telas-da-v1` · Base: `origin/main` em `83a5aa5` · Só portal · risco normal

## Goal

O portal mostra só o que existe na v1: Vagas, Candidaturas, Perfil e, para o dono, Convidados. O nome é AplicaAi em tudo que aparece, e nenhuma tela promete robô, envio automático, nota ATS ou cadastro manual.

## Success criteria

- [ ] Título da aba, `site.webmanifest`, `logo.svg`, menu e topo dizem AplicaAi. Nenhum texto visível nem nome acessível do portal diz FastApply ou Discord. O `LICENSE` não muda.
- [ ] Menu do computador e abas do celular: Vagas, Candidaturas, Perfil, nesta ordem. Convidados só para o dono.
- [ ] `#hoje`, `#fila`, `#agenda`, `#analises`, `#mentor`, `#integracoes`, endereço desconhecido e endereço vazio abrem Vagas.
- [ ] Quem entra cai em Vagas, com "Ainda não há vagas." e o botão para o Perfil.
- [ ] Nenhuma tela fala em robô, envio automático, nota ATS, Mentor ou cadastro manual.
- [ ] Lint, tipos, testes, build e Playwright passam.

## Files to read first

- `frontend/src/App.tsx`, `estado/rota.ts`, `componentes/Barra.tsx`, `componentes/Topo.tsx`, `componentes/resumo.ts`
- `telas/Perfil.tsx`, `telas/Candidaturas.tsx`, `telas/Convite.tsx`, `componentes/DetalheCandidatura.tsx`, `componentes/Quadro.tsx`, `componentes/Modais.tsx`
- `estado/loja.ts`, `estado/tela.ts`, `estado/sessao.ts`, `dados/exemplo.ts`
- Desenho: `docs/DESIGN.md` e `docs/visuals/design-v1/` (`estado-vazio.html` é a tela Vagas)

## Decisões

1. **Rotas:** `['vagas', 'candidaturas', 'perfil', 'convidados']`, com `vagas` como padrão. Endereço antigo ou desconhecido é trocado por `#vagas` com `replace`, para o botão Voltar não prender a pessoa. `#convite/...` fica intocado.
2. **O texto do card vence o desenho:** o título é "Ainda não há vagas.", não "Nenhuma vaga ainda". O quadro "Próxima busca às 18h" do desenho **não entra**: ainda não existe busca.
3. **Candidaturas fica como está, com dados de exemplo,** até a spec 004. Por isso "Dados de exemplo" passa a aparecer em qualquer largura de tela, em Candidaturas. No Perfil, aparece só enquanto o perfil for o de exemplo. Não aparece em Vagas nem em Convidados.
4. **Perfil perde só o que promete ATS, robô ou Mentor.** Nome, cargo e currículo ficam até a spec 003.
5. **"Sua busca por vagas no piloto automático." fica.** Está no desenho aprovado e fala da busca, não do envio. `Entrar.tsx` não muda.
6. **Não renomeie** as chaves `fastapply:aparencia` e `fastapply:perfil` do armazenamento do navegador. Ninguém as vê, e a troca perderia o tema salvo ou mexeria no que o FastApply guarda.
7. **O que sobra sem uso sai no mesmo PR,** com a prova de que ninguém mais importa. Nenhuma dependência nova.

## Comportamento

| Situação | O que acontece |
|---|---|
| Entrar, ou abrir com sessão válida e sem endereço | Vagas |
| Criar a conta pelo convite | Perfil, como hoje |
| Sair do convite ("Já tenho conta", "Continuar na minha conta") | Endereço vira `#vagas` (`Convite.tsx:67` e `:113`) |
| Convidado abre `#convidados` | Vagas, e o endereço vira `#vagas` |
| Tela Vagas | Logo, "Ainda não há vagas." e o botão escuro "Rever meu perfil", que abre o Perfil |
| Logo no menu e no topo | Vai para Vagas. Nome acessível "AplicaAi, ir para Vagas" |
| Menu do computador | Quatro itens, sem títulos de seção, sem contadores e sem o cartão do robô |
| Abas do celular | Três para o convidado, quatro para o dono, cada uma marcada quando é a atual |
| Perfil | Sem "Nota de ATS", sem Mentor e sem Atalhos. Ajuda do currículo: "Cole o código ou solte o arquivo aqui." |
| Resumo do Perfil no topo | "Seus dados e seu currículo" |
| Cartão e detalhe da candidatura | Saem "Nota X/10" (também do nome acessível), "Combina com você", "Quem enviou" e a comparação com o currículo. O histórico começa com "Enviada" |

## Steps

1. **Testes primeiro,** vistos falhar: rotas antigas, desconhecida e vazia; convidado em `#convidados`; botão Voltar depois da troca de endereço; menu e abas de dono e de convidado; tela Vagas; e uma busca por palavras proibidas no texto e nos nomes acessíveis de cada tela (FastApply, Discord, robô, ATS, Mentor).
2. **Rotas e casca:** `rota.ts`, `App.tsx` (sem `useRobo`), `Barra.tsx`, `Topo.tsx`, `resumo.ts`, os dois `#hoje` de `Convite.tsx` e a tela nova `telas/Vagas.tsx`.
3. **Nome:** `index.html`, `public/assets/site.webmanifest`, `public/assets/logo.svg` e comentários de `Marca.tsx` e `index.css`.
4. **Promessas:** `Perfil.tsx`, `DetalheCandidatura.tsx`, `Quadro.tsx` e o modal `nova` em `Modais.tsx` e `estado/tela.ts`.
5. **Apagar o que ficou sem uso,** conferindo cada um com busca antes:
   - telas `Hoje`, `Fila`, `Agenda`, `Analises`, `Mentor`, `Integracoes`;
   - `FormularioNova`, `Graficos`, `componentes/integracoes/`, `fluid/pet/`, `ui/Interruptor`, `ui/BotaoSeta`;
   - `dominio/ats`, `dominio/mentor`, `dominio/robo`, `estado/ats`, `estado/robo`, `estado/integracoes`, `lib/formato`;
   - em `loja.ts`, `funil.ts`, `exemplo.ts`, `tipos.ts`, `Icone.tsx` e `icones/`, só as partes sem uso. `sessao.ts` deixa de limpar as integrações e continua limpando o resto.
   - **Ficam:** `curriculo-exemplo.ts` (o Perfil usa), `icones/` do sol e da lua, `Animado` se o botão de tema usar, e os arquivos `LICENSE` de `fluid/` e `icones/`.
6. **Testes que já existem.** Regra: o teste só sai se a função dele saiu. Liste cada um no PR, com o motivo.
   - **Saem com a função:** Integrações, gráficos, ATS, Mentor, Fila, FormularioNova e contadores do robô.
   - **Mudam de tela, sem perder a checagem:** os de troca de conta em `acesso.test.tsx` e `acesso.e2e.ts`, que usam `#mentor` como tela de amostra. Prove o mesmo com as notas de uma candidatura e com um rascunho no Perfil: a conta seguinte não vê nada da anterior.
   - **Mudam de endereço:** `#hoje` vira `#vagas` em `acesso`, `convidados`, `barra`, `sessao`, `navegacao` e `topo`. `campos.e2e.ts` troca o campo do Mentor por um do Perfil. `icones.test.ts` espera AplicaAi.
   - **Continua como está:** o teste do "403 que ainda fala em FastApply". Ele simula uma API antiga e prova que o portal não repete o texto.
7. **Playwright nos três aparelhos:** as quatro telas, endereços antigos, e-mail longo no topo e no menu, botões de 44 px ou mais, sem rolagem para o lado. Porta livre 4191 ou maior, com `E2E_URL`.
8. **Documentos no mesmo PR:** a linha "Telas de dentro do app" do `README.md`, a tabela de pendências do `docs/DESIGN.md`, `specs/002-app-instalavel.md` e este plano.
9. **Checks completos** em `frontend/`: `npm ci`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`.

Um PR só. **Proibido:** publicar, enviar direto na main, force-push, enfraquecer ou pular teste, apagar teste de função que continua, mexer no FastApply ou em `fastapply-*`, trocar o branch ou atualizar a pasta principal, commitar `.env`, `apply_automation/dados/`, segredo ou dado pessoal, mostrar `.env.local`. Se aparecer dado que não seja de teste, pare e devolva ao PM.

## Junto com a APAI-14

Pode andar em paralelo, cada uma na sua worktree. As duas mexem em `acesso.test.tsx`, `convidados.test.tsx` e `acesso.e2e.ts`. Quem entrar em segundo atualiza a partir da main, resolve só essas partes e roda tudo de novo.

## Out of scope

- Instalar, ícones, offline, fontes e service worker (critérios 5 a 9 da spec 002).
- Perfil novo (spec 003), lista de vagas e Candidaturas novas (spec 004).
- Textos da API com o nome antigo (vão na APAI-15), caminhos internos do Go e nome do pacote npm.

## Risk

- **Dados de exemplo para gente de verdade:** Candidaturas ainda mostra empresas inventadas. O aviso visível reduz a confusão, mas a tela só fica honesta com a spec 004. Não publicar antes.
- **PR grande em linhas apagadas:** separe em commits (rotas, nome, promessas, código sem uso) para facilitar a revisão.
- **@Reviewer:** nada em uso foi apagado, e a lista de testes removidos bate com as funções removidas.
- **@Tester:** endereços antigos, botão Voltar, dono e convidado, troca de conta na mesma aba.
- **@Designer:** tela Vagas contra `estado-vazio.html`, com as diferenças da decisão 2, nos dois temas e nos três aparelhos.
- **@Security:** a troca de conta continua sem deixar dado da anterior.
- **@Documenter:** passo 8.
- **Desfazer:** reverter o PR. Não há mudança no banco nem no que está salvo no aparelho.
