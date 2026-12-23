# Plan APAI-24 — Perfil e currículo separados por conta no mesmo aparelho

Jira: [APAI-24](https://projectsbgg.atlassian.net/browse/APAI-24) (critérios e comentário com 4 pontos do PR #9) · Branch: `fix/APAI-24-perfil-por-conta`, a partir de `origin/main` (3048367), em worktree própria

## Goal
No mesmo navegador, cada conta vê só o próprio Perfil e currículo, e nada do que já está salvo se perde.

## Success criteria
- [ ] **C1:** a conta B nunca vê Perfil nem currículo da conta A: ao entrar, ao criar conta por convite, ao recarregar, na troca direta A → B e com duas abas abertas.
- [ ] **C2:** a conta A volta e vê o próprio Perfil e currículo.
- [ ] **C3:** o valor antigo (`fastapply:perfil`) continua no navegador, byte a byte. Só a conta do dono o recebe, uma vez.
- [ ] **C4:** testes escritos antes do código, que falham na `main` e passam depois. No PR, a lista dos que falharam.
- [ ] A mesma conta conferida de novo não apaga nada.
- [ ] `AGENTS.md` tem a regra das lojas de dados.

## Files to read first
- `frontend/src/estado/`: `loja.ts`, `sessao.ts`, `integracoes.ts`, `tela.ts`.
- `frontend/src/App.tsx`, `telas/Perfil.tsx`, `telas/Mentor.tsx`, `telas/Convite.tsx`, `telas/Entrar.tsx`, `componentes/MenuConta.tsx` (`usePessoa`).
- Testes: `testes/acesso.test.tsx` (bloco "o que uma conta deixa na memória"), `testes/sessao.test.tsx`, `testes/telas.test.tsx`, `e2e/api.ts`, `e2e/acesso.e2e.ts`.

## O que acontece hoje
- `loja.ts` lê `fastapply:perfil` ao carregar o arquivo, antes de saber quem entrou. `esquecerDados()` relê a mesma chave para qualquer conta.
- `Perfil` copia nome, cargo e currículo para `useState` ao abrir, e `Mentor` guarda a pergunta digitada e um relógio. Na troca direta A → B a tela não é remontada: mesmo com a loja certa, o texto de A ficaria na tela de B.
- Com duas abas, a que ficou aberta não sabe que a outra trocou de conta.

## Desenho

### 1. Uma chave por conta
| Chave | Conteúdo |
|---|---|
| `aplicaai:perfil:<id da conta>` | Perfil daquela conta. É a única que o portal grava |
| `fastapply:perfil` | Valor antigo. Só leitura: nunca grava nem apaga |
| `aplicaai:perfil-antigo` | Id da conta que recebeu o valor antigo |

- O id é o `Conta.id` (uuid da API). Não use e-mail na chave: fica à vista no navegador.
- As chaves novas nascem com `aplicaai:`. `fastapply:aparencia` não muda: tema não é dado pessoal e vale para o aparelho.
- A loja começa com `PERFIL_EXEMPLO`, sem ler o aparelho. Ela guarda também o id da conta aberta (`null` sem conta).
- `salvarPerfil` grava na chave desse id. Sem conta, não grava e usa o aviso de falha que já existe.
- Conta sem nada salvo, ou com valor ilegível na própria chave, vê o perfil de exemplo, como hoje. Nunca cai para o valor de outra conta.

### 2. Dono do que já está salvo
Não dá para saber quem gravou o valor antigo. **Regra: ele é da conta com `dono: true`.** O banco só aceita um dono, nada foi publicado e ainda não há como convidar ninguém pelo app. "A primeira conta que entrar" foi descartada: se fosse um convidado, ele veria o currículo do dono.

Ao abrir a conta:
1. Tem a própria chave: usa e para.
2. Não tem, é o dono, existe valor antigo, e `aplicaai:perfil-antigo` está vazia ou tem o id dele: grava primeiro esse id, depois copia o perfil para a chave dele. Se o id não puder ser gravado, não mostra o antigo. Se só a cópia falhar, mostra e tenta de novo na próxima vez.
3. Qualquer outro caso: perfil de exemplo.

**Copiar, e não mover:** em `localhost:5173` o FastApply e o AplicaAi dividem o mesmo armazenamento. Apagar a chave antiga apagaria o perfil do FastApply. A marca em `aplicaai:perfil-antigo` impede que um segundo dono (banco recriado, ou troca de dono no futuro) receba o valor.

### 3. Trocar junto com a conta
- No `useSessao.subscribe` que já existe: **sempre** que o id da conta muda, inclusive de "ninguém" para A, a loja recebe o perfil e o id da conta nova. Sem conta, recebe o exemplo e `null`.
- `esquecerDados()` continua limpando as três lojas quando havia uma conta antes, sem ler o aparelho.
- Mesmo id: não mexe em nada.
- `App`: `<Portal key={id da conta} />`. A troca direta remonta as telas e leva junto rascunho, relógio do Mentor e modal.
- Cuidado com import em círculo: `sessao.ts` já importa `loja.ts`. A loja recebe o id, não importa a sessão.

### 4. Duas abas
- Canal do navegador (`BroadcastChannel`, nome `aplicaai:conta`). A mensagem é só o id da conta, ou `null`.
- **Quem avisa:** `definirConta` e `sair` com sucesso. `carregar` não avisa, senão as abas ficam se chamando.
- **Quem recebe:** mesmo id e sem `carregar` em andamento: ignora. Nos outros casos, põe `situacao: 'carregando'` e `conta: null` na hora (os dados somem da tela e da memória) e chama `carregar()`. A API diz quem está dentro; a mensagem nunca define a conta.
- Se a API não responder, a aba mostra a tela de erro que já existe, sem dados. É de propósito.
- **Resposta atrasada:** numere os pedidos de `carregar`. `definirConta`, `sair` com sucesso e um novo `carregar` cancelam a resposta do anterior. Sem isso, um `/v1/account` antigo pode devolver a conta A depois da troca.
- Sem `BroadcastChannel` (navegador antigo), o portal funciona como hoje e não quebra.
- Rascunho não salvo na aba antiga se perde quando a conta muda. É o esperado.

### 5. AGENTS.md
Em "Project-specific rules", uma linha em inglês: every new portal data store is reset in `esquecerDados()` (`frontend/src/estado/sessao.ts`), and personal data saved on the device has the account id in its key.

## Steps
1. **Testes de unidade (falhando)** em `acesso.test.tsx`:
   - A salva o perfil, sai, B entra: B vê o exemplo. A volta e vê o seu.
   - Conta criada pelo convite, com perfil de A salvo: não vê nada de A.
   - Recarregar com B: teste a leitura a partir do armazenamento, com a loja recém-criada (`vi.resetModules` e import dinâmico).
   - Troca direta A → B (`definirConta(B)` com A dentro) com a tela Perfil aberta e rascunho no currículo: nem o campo, nem a loja, nem o Mentor têm algo de A.
   - Mesma conta de novo (`definirConta(A)` e `carregar()` que devolve A): recados, notas, candidaturas e perfil continuam.
   - Valor antigo: dono recebe; convidado não recebe, antes ou depois do dono; segundo dono não recebe; a chave antiga fica igual em todos os casos; dono que já tem perfil próprio não é sobrescrito; valor antigo ilegível não quebra.
   - Armazenamento bloqueado (`getItem` e `setItem` lançam erro): abre com o exemplo e avisa ao salvar.
   - Duas abas: mensagem com outro id ou `null` limpa na hora, antes de a API responder; API fora do ar não traz A de volta; mesmo id não faz pedido; `carregar` não envia mensagem; resposta atrasada de A é descartada.
2. **Implementar** 1, 2 e 3; depois 4. Se `loja.ts` ficar confuso, leitura e gravação podem ir para `estado/perfil-salvo.ts`. Nada além disso.
3. **Testes de tela** em `e2e/acesso.e2e.ts`:
   - A salva o Perfil, sai, B entra, recarrega: não vê. A volta e vê.
   - Duas páginas no mesmo contexto: a segunda sai e entra como B; a primeira deixa de mostrar A sem ninguém tocar nela.
   - O bloqueio de `/v1/**` em `e2e/api.ts` hoje é por página. Passe para o contexto (`context.route`), para valer também na segunda aba. As simulações por página continuam tendo prioridade.
4. **`AGENTS.md`** e este plano no mesmo PR.
5. **App real:** duas contas em banco próprio, no roteiro de C1 a C3 e duas janelas lado a lado.

### Testes atuais que mudam
| Teste | Motivo |
|---|---|
| `acesso.test.tsx`: "sair e entrar com outra conta, sem apagar o perfil salvo no aparelho" | Hoje espera que B veja "Lia Souza" e cita esta tarefa. Passa a esperar o contrário, e que o perfil de A continue salvo |
| `telas.test.tsx`: "a nota muda com o currículo e o perfil é salvo" | Precisa de uma conta aberta e confere a chave nova |

Nenhum teste é apagado. Se outro precisar mudar, diga qual e por quê no PR.

**Cuidado com o canal nos testes:** ele também passa entre threads do Node. Confirme que o Vitest roda cada arquivo em processo separado (`pool: 'forks'`). Se não, simule o canal. Feche os canais que o teste abrir.

## Ambiente
- A API do FastApply pode estar ligada na porta 8080. Testes de tela só com `/v1` simulado. Para o app real, use `PORTAL_PORTA`, `API_PORTA`, `BANCO_PORTA` e nome de projeto Docker próprios, e remova só o que você criou.
- Rode em `frontend/`: `lint`, `format:check`, `typecheck`, `test`, `test:e2e`, `build`. A API não muda.

## Out of scope
- Guardar o Perfil no servidor e apagar tudo (specs próprias). **Para a tarefa de apagar:** ela terá de remover também `fastapply:perfil` e `aplicaai:perfil-antigo`.
- Criptografar o que fica no navegador. Quem abre as ferramentas do navegador nesse aparelho ainda lê os dados.
- Juntar edições da mesma conta em duas abas: vale a última gravação, como hoje.
- Trocar `fastapply:aparencia`, o nome "Alex Moreira" do exemplo, campos abaixo de 16px, API e banco.
- Sessão que vence com a aba parada: ela só percebe na próxima conferência. Se outra conta entrar, o canal avisa.

## Risk
**high** (dado pessoal entre contas). Para `@Security`: troca direta, duas abas com a API fora do ar, resposta atrasada, valor antigo com conta convidada, e nenhum id ou e-mail em endereço ou console.

**Desfazer:** reverter o PR. A chave antiga continua intacta, então o portal volta a ler o que lia. O que foi salvo nas chaves novas fica guardado, mas não aparece até a mudança voltar. Reverter também traz de volta o vazamento entre contas: não reverter com convidados ativos.

**Não testado neste plano:** iPhone e Android de verdade (APAI-23 cobre simulados). Uma aba suspensa pelo celular pode receber o aviso só ao voltar para a tela.
