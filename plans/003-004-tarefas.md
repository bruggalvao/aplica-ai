# Specs 003 e 004: quebra em tarefas

Specs: `specs/003-perfil-e-conta.md` e `specs/004-vagas-e-triagem.md` (aprovadas em 2026-12-24) · ADRs: 0011 e 0012 (propostos) · Desenho: `docs/visuals/design-v1/` e `docs/visuals/favoritar-candidatar/`
Estado: **aprovada pelo usuário em 2026-12-24.** Cards criados no Jira (APAI-35 a APAI-46).
Base lida: `origin/main` em `21d70dd` mais o branch da APAI-30 em `95c324f`.
"P7" é o critério 7 da spec 003 (Perfil). "V7" é o critério 7 da spec 004 (Vagas).

## Ordem

```mermaid
flowchart LR
  A15[APAI-15 API nova senha] --> A16[APAI-16 telas nova senha]
  A15 --> A36[APAI-36 API do Perfil]
  A35[APAI-35 Candidaturas sem dados de exemplo] --> A37[APAI-37 tela Perfil]
  A36 --> A37
  A37 --> A31[APAI-31 app instalável]
  A15 --> A39[APAI-39 excluir conta]
  A31 --> A39
  A17[APAI-17 teste na Vercel] --> A18[APAI-18 limite por origem]
  A16 --> P((APAI-45 Primeira publicação))
  A18 --> P
  A39 --> P
  A36 --> A38[APAI-38 API vagas e marcas]
  A38 --> A40[APAI-40 tela Vagas]
  A38 --> A41[APAI-41 API candidatura]
  A40 --> A42[APAI-42 marcas na vaga aberta]
  A40 --> A43[APAI-43 tela Candidaturas]
  A41 --> A43
  A42 --> A44[APAI-44 Candidatar e Me candidatei]
  A43 --> A44
  A44 --> A46[APAI-46 arrastar e tutorial]
```

| Rodada | Frente 1 | Frente 2 |
|---|---|---|
| 1 | APAI-15: API da nova senha | APAI-35: Candidaturas sem dados de exemplo |
| 2 | APAI-36: API do Perfil | APAI-16: telas da nova senha |
| 3 | APAI-17: teste na Vercel (precisa do OK do usuário) | APAI-37: tela Perfil |
| 4 | APAI-18: limite por origem | APAI-31: app instalável |
| 5 | APAI-39: excluir conta | APAI-38: API de vagas e marcas |
| **Marco** | **Primeira publicação** (precisa do OK do usuário). APAI-38 não trava | |
| 6 | APAI-41: API da candidatura | APAI-40: tela Vagas |
| 7 | APAI-43: tela Candidaturas | APAI-42: marcas na vaga aberta |
| 8 | APAI-44: Candidatar e "Me candidatei" | |
| 9 | APAI-46: arrastar e tutorial | |

Se o OK da APAI-17 demorar, APAI-39 e APAI-38 passam na frente. Só a publicação espera.

**Por que publicar antes da spec 004:** sem a busca não existe vaga em produção, então as telas de vagas ficariam vazias de qualquer jeito. O que essa publicação entrega é convite, login, nova senha, Perfil, excluir conta e app no celular. **Ela ainda não mostra vagas.** Para o app ser útil, faltam a 004 e a busca.

**Para ganhar tempo:** a spec da busca pode ser escrita já. A programação dela só depende de APAI-36 e APAI-38, e pode andar ao lado das telas de vagas.

Regras das duas frentes:

- Valem as regras de `plans/APAI-1-tarefas.md`: uma worktree e um PR por tarefa, no máximo duas em programação.
- **Uma migração por vez, na ordem do número:** APAI-15 = `00007`, APAI-36 = `00008`, APAI-38 = `00009`, APAI-41 = `00010`. Duas tarefas com migração nunca ficam na mesma rodada.
- **Perfil em fila:** APAI-37 → APAI-31 → APAI-39. **Vagas em fila:** APAI-40 → APAI-42 → APAI-44 → APAI-46.
- APAI-43 e APAI-42 mexem na vaga aberta: APAI-43 só a abre para leitura. Os botões de corrigir ficam na APAI-44.

## Tarefas

| Tarefa | Depende de | risk:high | Critérios | Plano |
|---|---|---|---|---|
| APAI-35 Candidaturas sem dados de exemplo | APAI-30 | não | V11 (vazio), "sem vaga de exemplo" | `plans/APAI-35.md` |
| APAI-36 API do Perfil e lista de cargos | APAI-15 | sim: banco e dado pessoal | P1 a P7 (servidor) | `plans/APAI-36.md` |
| APAI-37 Tela Perfil | APAI-35, APAI-36 | não | P1 a P9, menos instalar | `plans/APAI-37.md` |
| APAI-39 Excluir conta, API e tela | APAI-15, APAI-37, APAI-31 | sim: apaga dados | P10, P11 | `plans/APAI-39.md` |
| APAI-38 API de vagas e marcas | APAI-36 | sim: banco e isolamento | V1, V2, V3, V8, V9 (servidor) | `plans/APAI-38.md` |
| APAI-40 Tela Vagas: lista, filtros e vaga aberta | APAI-38 | não | V1, V2, V11 | depois da APAI-38 |
| APAI-42 Favoritar, descartar, desfazer e nota | APAI-40 | não | V3, V8 | depois da APAI-40 |
| APAI-41 API: candidatura com cópia da vaga | APAI-38 | sim: banco e apagar dado | V7, V9, V10 (servidor) | `plans/APAI-41.md` |
| APAI-43 Tela Candidaturas | APAI-35, APAI-40, APAI-41 | não | V7 (grupos), V8 ("Sua nota"), V11 | depois da APAI-41 |
| APAI-44 "Candidatar" e "Me candidatei" | APAI-42, APAI-43 | não | V6, V7 (marcar e corrigir) | depois da APAI-43 |
| APAI-46 Arrastar e tutorial | APAI-44 | não | V4, V5 | depois da APAI-44 |

As telas da spec 004 só ganham plano quando a API delas estiver na `main`, para o plano citar o código que existe. O aceite já está fechado:

- **APAI-40:** quatro filtros; cartão com cargo, empresa, fonte, modalidade, cidade e nível, dizendo o que não foi informado; descrição inteira como texto; lado a lado no computador, tela cheia no celular; abrir tira a etiqueta "Nova" sem tirar o cartão da lista até recarregar; vazio, carregando, falha e sem internet; contador de novas no menu. O botão "Candidatar" abre o site em outra aba, só `http` e `https`, sem passar o endereço do app (`noopener noreferrer`). A pergunta vem na APAI-44.
- **APAI-42:** Favoritar e Descartar na vaga aberta; "Desfazer" por 8 segundos, pausado com foco ou mouse; no celular descartar volta à lista, no computador abre a próxima; nota que se limpa ao tocar de novo; em falha, a tela volta ao estado anterior e avisa.
- **APAI-43:** dois grupos com contador; "Virou entrevista" muda de grupo e tem "Desfazer"; "Sua nota" e "Ver vaga" (abre a cópia guardada).
- **APAI-44:** "Você se candidatou?" ao voltar do site; "Sim" leva a Candidaturas; "Ainda não" ou fechar não muda nada; "Me candidatei" na vaga aberta; corrigir a marca pela vaga aberta; toque duplo não cria duas.
- **APAI-46:** só toque e até 1023px; 110px ou gesto rápido; rolar ganha; gesto a partir da borda não conta; tutorial uma vez por aparelho e só com vaga na lista.

## Banco

```mermaid
erDiagram
  account ||--o| profile : "o que procura"
  account ||--o{ account_job : "recebeu"
  job ||--o{ account_job : "chegou a"
  account ||--o{ application : "se candidatou"
  job |o--o{ application : "origem"
  profile {
    uuid account_id PK
    text_array roles "códigos da lista"
    text_array custom_roles "escritos à mão"
    text_array levels
    text_array work_modes
    boolean accepts_abroad
    text city
    smallint_array search_hours
    timestamptz updated_at
  }
  job {
    uuid id PK
    text external_id UK
    text source
    text title
    text company
    text url
    text description
    text level "vazio = não informado"
    text work_mode
    text city
    boolean abroad
    text salary
    timestamptz published_at
    timestamptz created_at
  }
  account_job {
    uuid account_id PK
    uuid job_id PK
    timestamptz found_at
    timestamptz seen_at
    boolean favorite
    timestamptz discarded_at
    smallint rating "1 a 10"
  }
  application {
    uuid job_id FK "nova coluna"
    text job_copy "url, descrição, nível, modalidade, cidade, salário"
  }
```

- **`profile`** some junto com a conta (`ON DELETE CASCADE`).
- **`job`** é uma para todos. **`account_job`** diz quem recebeu cada vaga e guarda as marcas da pessoa. Sem essa linha, a vaga não existe para ela (404).
- **`application`** guarda uma cópia. Se a vaga sair do banco, a candidatura fica inteira.
- Só a busca grava em `job` e cria linhas em `account_job`. Nenhuma rota do portal faz isso.

## API nova

Todas exigem sessão, e as que gravam recusam outros sites. Nenhuma recebe o id de outra pessoa.

| Rota | Para quê | Tarefa |
|---|---|---|
| `GET /v1/roles` | Lista pronta de cargos, com área e nomes parecidos | APAI-36 |
| `GET /v1/profile` | O próprio perfil, ou o padrão se nunca salvou | APAI-36 |
| `PUT /v1/profile` | Salva o perfil inteiro | APAI-36 |
| `DELETE /v1/account` | Exclui a própria conta. Dono: 409 | APAI-39 |
| `GET /v1/jobs?filtro=novas\|todas\|favoritas\|com_nota` | Lista, mais novas primeiro | APAI-38 |
| `GET /v1/jobs/{id}` | Vaga com a descrição inteira | APAI-38 |
| `PUT /v1/jobs/{id}/seen` | Deixa de ser "Nova" | APAI-38 |
| `PUT` e `DELETE /v1/jobs/{id}/favorite` | Favorita e desfaz | APAI-38 |
| `PUT` e `DELETE /v1/jobs/{id}/discard` | Descarta e desfaz | APAI-38 |
| `PUT` e `DELETE /v1/jobs/{id}/rating` | Dá nota e limpa | APAI-38 |
| `PUT` e `DELETE /v1/jobs/{id}/application` | "Me candidatei" e corrigir | APAI-41 |

"Virou entrevista" usa as rotas de etapa de `/v1/applications` que já existem, com uma etapa nova, `entrevista`.

## O que a spec não dizia e foi decidido aqui

| Assunto | Decisão |
|---|---|
| O que é "Nova" | A pessoa ainda não abriu a vaga. Favoritar pelo gesto não conta como abrir |
| Vaga em que a pessoa se candidatou | Sai dos quatro filtros de Vagas e passa a existir só em Candidaturas, como diz o `DESIGN.md` |
| Limites do perfil | Até 10 cargos, sendo até 5 escritos à mão, com 2 a 60 letras cada. Cidade com até 80 |
| Horários | Pelo menos 1 e no máximo 2, diferentes, no horário de Brasília |
| Cidade só com "remoto" marcado | Opcional; se estiver escrita, fica guardada |
| "Desfazer" depois de descartar | Volta como estava, com favorita e nota |

## O que a spec da busca recebe do Perfil

**Entrada, por pessoa ativa** (com perfil salvo, não bloqueada):

- Cargos da lista, cada um com seus nomes em ordem: primeiro o mais comum em português, depois em inglês.
- Cargos escritos à mão, procurados como foram escritos.
- Níveis, modalidades, cidade, "aceito vaga remota de outros países" e os horários.
- **Para o robô vão só esses termos.** Nunca id, e-mail ou quem pediu (ADR 0004).

**Saída:** uma linha em `job` por vaga e uma em `account_job` por pessoa que combina.

**Regras que a spec precisa fechar:**

1. **Limite de buscas.** Hoje o robô faz, para cada nome, 2 locais com até 2 páginas, com pausa de 1,2 a 2,6 segundos, e depois abre cada vaga. Uma pessoa com 10 cargos de 5 nomes daria até 200 páginas de busca, uns 6 minutos só de pausa. Proposta: mandar ao site no máximo 2 nomes por cargo (1 em português e 1 em inglês) e usar **todos** os nomes só para conferir o título. Falta um teto por rodada e uma ordem justa quando ele estourar.
2. **Juntar pedidos iguais.** Mesmo nome, local e modalidade é uma busca só, para todas as pessoas.
3. **Conferir o título sem se perder na grafia.** Hoje "Desenvolvedor(a) Backend" não casa com "desenvolvedor backend", nem "Back-end" com "backend". A comparação precisa ignorar gênero, "(a)", "Pessoa" e hífen. Sem isso, a lista de nomes teria de dobrar.
4. **Nomes largos:** "Gerente de Projetos" e "Coordenador" existem fora de tecnologia. Precisam de um segundo sinal.
5. **Cargos de liderança.** Os filtros padrão do robô jogam fora "lead", "manager", "gerente", "diretor" e "head". Eles não podem valer para quem escolheu esses cargos.
6. **Modalidade.** LinkedIn e Gupy hoje só trazem vaga remota. Híbrido, presencial e cidade são trabalho novo.
7. **Nível.** O robô não o devolve. Sem informação, a vaga aparece como "nível não informado" para todos os níveis.
8. **Descrição inteira.** O robô corta em 6.000 letras; a spec 004 proíbe corte.
9. **Identificador estável.** O código do LinkedIn hoje inclui o nome da empresa. `external_id` deve ser só a fonte e o número da vaga, para não repetir vaga.
10. **Cidade é texto livre.** A busca precisa reconhecer "São Paulo", "Sao Paulo" e "São Paulo, SP".
11. **Perfil mudou:** só as próximas buscas mudam. Vagas já recebidas ficam.
12. **30 dias:** nunca apagar vaga favoritada, com nota ou com candidatura. Da descartada, guardar só o identificador.
13. **Só "Candidatura simplificada"?** O LinkedIn hoje pula as vagas com candidatura no site da empresa. Pergunta do usuário, ainda aberta.

## Riscos

- **Excluir conta não tem volta.** Teste com duas pessoas: some tudo de uma e nada da outra.
- **Isolamento:** toda consulta de perfil, vaga e candidatura leva a conta na condição. Testes sempre com duas contas.
- **Texto de fora:** descrição, título e link vêm de sites. São texto, nunca código da página.
- **Remover telas antigas remove testes delas** (APAI-35 e APAI-37). O PR lista cada um com o motivo, como na APAI-30.
