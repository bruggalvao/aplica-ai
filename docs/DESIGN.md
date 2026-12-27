# DESIGN — AplicaAi

Status: Aprovado (2026-12-22, pelo usuário), com a mudança de favoritar, arrastar (com tutorial) e "Candidatar" e as telas do acesso por convite (APAI-1) aprovadas no mesmo dia.

Como as telas da v1 devem parecer e se comportar. Só muda com aprovação do usuário. Telas de exemplo: `docs/visuals/design-v1/` (visão geral em `1-visao-geral.png`). Favoritar, arrastar e "Candidatar": `docs/visuals/favoritar-candidatar/`; a lista e a vaga aberta de lá valem sobre as de `design-v1`. Acesso por convite: `docs/visuals/APAI-1/` (resumo em `telas-resumo.png`); Entrar, Criar conta e Convidados de lá valem sobre as de `design-v1`.

## Principles
- A identidade atual fica: robozinho ciano no bloco preto, Outfit e Geist, blocos de cor sem borda e sem degradê. O degradê só existe dentro do desenho da logo.
- Amarelo é só a ação principal, uma por tela.
- Celular primeiro: tudo se faz com um polegar. Arrastar é atalho, nunca o único caminho: toda ação tem botão, na lista ou na vaga aberta.
- O cargo vem antes da empresa.
- A tela só promete o que a v1 faz: o app procura, a pessoa se candidata.

## Tokens
Fonte: `frontend/src/index.css`. Os marcados com **novo** ainda não existem no código.

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| fundo | #f3f3f0 | #111111 | Fundo da tela |
| lateral | #ffffff | #0a0a0a | Menu lateral e abas |
| cartão | #ffffff | #1c1c1c | Cartões |
| elevada | #ecece8 | #262626 | Campos, etiquetas, botão secundário |
| divisor | #e2e2de | #2a2a2a | Linha entre itens |
| texto | #111111 | #f5f5f5 | Texto |
| suave | #3a3a3a | #c4c4c4 | Texto longo |
| apagado | #5c5c5c | #a6a6a6 | Texto de apoio |
| amarelo | #ffce00 | #ffce00 | Ação principal, com texto #111111 |
| ciano-vivo | #00effb | #00effb | Só dentro do desenho da logo |
| marca-ciano | #00a9d5 | #00a9d5 | Opção escolhida, com texto #111111 |
| ciano-chip | #d9f1f8 | #0d3440 | Fundo da etiqueta "Nova" |
| verde-fundo | #ddf4e7 | #13301f | Fundo da etiqueta "Sua nota" |
| candidatei | #86dbf2 | #86dbf2 | Cartão "Me candidatei" |
| entrevista | #ffb8d0 | #ffb8d0 | Cartão "Entrevista" e contador das abas |
| marca-violeta | #ae9fff | #ae9fff | Etiqueta e botão "Favorita", com ícone e texto #111111 |
| texto-ciano | #066a87 | #35c3e8 | Texto ciano |
| texto-verde **novo** | #1b6b43 | #58cf93 | Texto verde |
| texto-erro | #b3341a | #ff7a5c | Erro e ação que apaga |
| foco | #0a8aaf | #35c3e8 | Contorno do item em foco |

Raios: cartão 24, bloco 18, campo 14, botão e etiqueta em pílula. Espaços: 12 entre cartões, 20 (celular) ou 24 (computador) dentro deles.

## Typography
| Estilo | Fonte / tamanho / peso | Uso |
|---|---|---|
| Título da tela | Outfit 40 (celular 32) / 500 | Nome da tela |
| Título da vaga | Outfit 30 / 500 | Vaga aberta |
| Título de cartão | Outfit 20 / 500 | Seções |
| Cargo na lista | Geist 16 / 600 | Lista de vagas |
| Texto | Geist 15 / 400 | Padrão |
| Apoio | Geist 13 / 400 | Rótulos, datas |
| Etiqueta | Geist 12 / 600 | Menor tamanho de texto (exceção: número do contador, 11) |

Campos usam 16, para o iPhone não dar zoom.

## Layout
- **Até 1023px:** uma coluna, margem 16, abas flutuantes embaixo (76 de altura).
- **A partir de 1024px:** menu lateral de 248 e conteúdo ao lado.
- **Abas:** Vagas, Candidaturas, Perfil. Convidados só aparece para o dono.
- Respeitar a área segura do iPhone (`viewport-fit=cover`).

## Components
| Componente | Variantes | Estados | Notas |
|---|---|---|---|
| Botão | primário, secundário, texto, perigo | normal, foco, desativado, enviando | 44 de altura; 56 na ação principal |
| Campo | texto, senha, lista | normal, foco, erro | Rótulo acima, erro abaixo. Estado travado (fundo da tela, cadeado e uma linha dizendo por quê); senha com "Mostrar" e a dica "8 caracteres ou mais." |
| Etiqueta | neutra, nova, nota, favorita | — | "Nível não informado" quando faltar. Favorita: lilás, com coração cheio e a palavra; não é botão |
| Opção | marcada, desmarcada | normal, foco | Marcada tem ✓, não só cor |
| Filtro em pílula | 2 ou 3 opções; 4 em Vagas | escolhida, foco | Troca de lista; em tela estreita, rola para o lado |
| Nota | 1 a 10 | vazia, escolhida | Opcional; tocar de novo limpa |
| Cartão de vaga | lista, candidatura | normal, foco, aberta | A aberta ganha contorno só no computador. na lista, um botão só, "Candidatar" (secundário); o resto do cartão abre a vaga |
| Botão Favoritar | — | normal, foco, marcado | Só na vaga aberta. Marcado: lilás e coração cheio, não só cor |
| Aviso no formulário | erro, sucesso | — | Fica acima dos campos quando o problema não é de um campo só |
| Pergunta | "Você se candidatou?", tutorial, bloquear | aberta | Painel embaixo no celular, janela no centro no computador |
| Próxima busca | — | em dia, falhou | Neutro; o amarelo fica para a ação |
| Aviso rápido | sucesso, erro | — | Com "Desfazer" depois de marcar ou descartar. também ao favoritar; fica 8 segundos e pausa com foco ou mouse em cima |

## Patterns
- **Vagas:** em lista, com filtros Novas, Todas e Com nota. Tocar numa vaga abre a descrição completa, sem corte. No computador, lista e detalhe lado a lado; no celular, o detalhe ocupa a tela e os botões ficam fixos embaixo.
- **Favoritas:** filtro entre Todas e Com nota. A favorita continua na lista; ao virar candidatura, passa para Candidaturas.
- **Arrastar:** só por toque, na lista, até 1023px. Direita favorita e o cartão volta ao lugar; esquerda descarta e o cartão sai. Vale a partir de 110 px ou de um gesto rápido; antes disso, o cartão volta. Rolar a lista tem prioridade, e gesto que começa na borda da tela é ignorado (é o "voltar" do iPhone). Arrastar uma favorita para a direita não a desmarca; para isso, tocar em Favoritar na vaga aberta. Gesto rápido é a partir de 500 px/s, com pelo menos 40 px. A borda ignorada tem 24 px de cada lado. Na vaga que já é favorita, a faixa diz "Favorita". A última vaga da lista sai sem deslizar.
- **Tutorial de arrastar:** painel único na primeira vez em Vagas, só onde o gesto existe e quando já há vaga na lista. Fecha em "Entendi", tocando fora ou com Esc, e não volta naquele aparelho. Os dois exemplos se mexem uma vez; com "reduzir movimento", ficam parados. No computador não aparece. Com o celular deitado, os dois exemplos ficam lado a lado.
- **Candidatar:** abre o site da vaga em outra aba e deixa no app a pergunta "Você se candidatou?". "Sim, me candidatei" leva para Candidaturas; "Ainda não" ou fechar deixa a vaga onde estava. O app não envia candidatura.
- **Vaga aberta:** "Candidatar" em amarelo no lugar de "Abrir vaga no site"; embaixo, Descartar, Me candidatei e Favoritar. No computador, esses botões ficam no painel ao lado da lista. Descartar no celular volta para a lista; no computador, abre a próxima vaga. Nos dois, com "Desfazer".
- **Marcar:** "Me candidatei" leva a vaga para Candidaturas; entrevista se marca lá, em "Virou entrevista", e não na vaga aberta; "Descartar" a tira da lista.
- **Candidaturas:** dois grupos. "Virou entrevista" muda de grupo. Para corrigir uma marca, abrir a vaga.
- **Convite:** o link aparece uma vez, com "Copiar link". O dono digita o e-mail antes; o cartão do link diz para quem é e que vale 24 horas. Convites pendentes ficam em lista, com "Cancelar convite". E-mail que já tem conta dá erro no campo.
- **Senha esquecida:** "Esqueci minha senha" abre um aviso, igual para todos e sem formulário: pedir um link novo a quem convidou. Nenhuma tela promete e-mail. O link gerado em Convidados usa o mesmo cartão do convite, vale 1 hora e só existe para quem pode entrar. Depois de salvar a senha nova, volta para Entrar com "Senha nova salva. Entre com ela."; com outra conta aberta, continua nela, com um aviso rápido.
- **Entrar com erro:** uma mensagem só, "E-mail ou senha incorretos.". Depois de 10 erros, pede 15 minutos e desativa o botão.
- **Link que não vale mais:** diz o prazo e o próximo passo: pedir outro a quem convidou. Não há botão para pedir. Não diz se foi usado, cancelado ou venceu.
- **Primeira conta, a do dono:** mesma tela do convite, com o e-mail travado.
- **Convite com outra conta aberta:** mostra as duas contas e oferece "Sair e abrir o convite".
- **Bloqueio:** pede confirmação e diz o que acontece; desbloquear é direto. O dono não tem o botão na própria linha. Quem está bloqueado vê uma tela que diz com quem falar.
- **Excluir minha conta:** confirmação que diz o que some e pede a senha atual. O dono não pode se excluir: no lugar do botão, a tela explica.
- **Vazio:** diz quando é a próxima busca e leva ao Perfil. em Favoritas, ensina a arrastar para a direita (celular) ou a abrir a vaga e clicar em Favoritar (computador).
- **Carregando:** blocos no formato da lista.
- **Falha na busca:** diz o que houve e quando tenta de novo; as vagas antigas continuam.
- **Sem internet:** tela própria com "Tentar de novo". Não mostra vagas guardadas. Usa a fonte do sistema, porque só esse arquivo fica guardado no aparelho.
- **Instalar:** passo a passo no iPhone, botão no Android; entrada pelo Perfil. O passo a passo do iPhone abre em painel, e o botão no Perfil é cinza.
- **Tema:** segue o aparelho; dá para trocar no Perfil.
- **Logo:** anima uma vez quando o app abre ou recarrega e depois fica parada. Trocar de tela não repete. Com "reduzir movimento", fica sempre parada.

## Accessibility
- Contraste mínimo 4,5 no texto e 3 no contorno de foco, nos dois temas.
- Área de toque mínima de 44×44.
- Tudo funciona pelo teclado, com foco visível.
- Cor nunca é o único sinal.
- Respeitar "reduzir movimento".

## Ajustes no código atual
Para virar tarefa depois da aprovação.

| O que há hoje | O que fazer |
|---|---|
| Texto ciano, verde e de erro no tema claro com contraste de 1,7 a 2,6 | Usar os tokens novos |
| Textos de 10 e 11px, botões de 34 e 36px | Mínimo 12 e, no celular, 44 |
| O robô corta a descrição da vaga em 6.000 caracteres | Guardar e mostrar a descrição inteira |
