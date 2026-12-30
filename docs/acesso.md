# Guia de acesso

A entrada no AplicaAi é só por convite, com e-mail e senha. O **dono** é quem convida.

> [!IMPORTANT]
> Só o ambiente de teste (DEV, com dados fictícios) está no ar; a versão oficial (PROD) ainda não foi publicada. O link de convite aponta para o endereço configurado em `PORTAL_URL`: se ele for `localhost`, só abre no computador onde o app está rodando.

## Primeiro acesso (conta do dono)

Só existe enquanto o app não tem dono.

1. Defina `DONO_EMAIL` e `DONO_CODIGO` na configuração e suba a API: veja [Primeiro acesso](../backend/README.md#primeiro-acesso).
2. Abra `<endereço do portal>/#convite/<código>`.
3. A tela **Criar conta** já vem com o seu e-mail. Crie uma senha de 8 a 256 caracteres. Você entra direto, no Perfil.
4. Apague `DONO_EMAIL` e `DONO_CODIGO` (os dois) e reinicie a API.

## Convidar

Só o dono vê a tela **Convidados**: no computador, no menu ao lado; no celular, na aba de baixo.

1. Escreva o e-mail da pessoa e toque em **Gerar convite**.
2. Toque em **Copiar link** e mande para a pessoa. O app não envia o link.

O link vale **24 horas**, **uma vez**, só para aquele e-mail, e **aparece só na hora**. Sair da tela ou tocar em **Convidar outra pessoa** faz ele sumir.

A pessoa abre o link, cria a senha (8 caracteres ou mais) e já entra, no Perfil. Depois ela aparece em **Pessoas**, quando a lista for carregada de novo.

## Trocar o convite

Perdeu o link, ou ele venceu? Gere de novo para o **mesmo e-mail**. O anterior para de valer e a lista continua com um convite só.

## Cancelar

Em **Convites pendentes**, toque em **Cancelar convite**. O link para de valer na hora, sem pedir confirmação. Se foi engano, gere outro.

Cancelar só vale para quem ainda não criou a conta. Depois disso, use o bloqueio.

## Bloquear e desbloquear

Em **Convidados**, na lista **Pessoas**. Só o dono faz, e ele mesmo não pode ser bloqueado.

- **Bloquear:** toque em **Bloquear** na linha da pessoa e confirme. Ela perde o acesso em todos os aparelhos, e os dados ficam guardados.
- **Desbloquear:** toque em **Desbloquear**, sem confirmação. A pessoa entra de novo com a mesma senha.

O servidor recusa os pedidos da pessoa bloqueada na hora, mas uma tela já aberta só volta para **Entrar** quando a página é recarregada.

**A busca automática ainda não existe**: o bloqueio só fica marcado, para ela respeitar quando existir.

## Senha esquecida

O app não envia e-mail. Quem esqueceu a senha pede um link ao dono.

1. O dono abre **Convidados** e toca em **Link de nova senha**, na linha da pessoa.
2. Toca em **Copiar link** e manda para ela. O link vale **1 hora**, **uma vez**, e **aparece só na hora**. Gerar outro acaba com o anterior.
3. A pessoa abre o link, cria a senha nova (8 caracteres ou mais) e entra com ela. A conta sai de todos os aparelhos.

Quem está bloqueado não tem o botão: desbloqueie antes. Bloquear a pessoa acaba com o link.

**O dono esqueceu a própria senha?** A tela **Entrar** diz para pedir o link a quem convidou, mas isso não vale para ele. Quem cuida do servidor cria um [código de emergência](../backend/README.md#perdi-a-senha-do-dono), que abre a mesma tela de senha nova.

## Entrar e sair

- **Entrar:** e-mail e senha, na tela inicial.
- **Quanto dura:** a sessão acaba depois de 30 dias sem uso. Cada uso renova o prazo.
- **Sair:** abra o menu da conta (no computador, seu e-mail na lateral; no celular, o círculo no topo) e toque em **Sair**.

## Excluir a conta

Cada convidado exclui a própria conta, em **Perfil**, no cartão **Sua conta**.

1. Toque em **Excluir minha conta**.
2. Escreva a sua senha atual e confirme.

Some tudo na hora: perfil, vagas marcadas, notas, candidaturas e entrevistas. **Não dá para desfazer**, e a conta sai de todos os aparelhos. Para voltar, a pessoa precisa de um convite novo e começa do zero.

O dono não pode excluir a própria conta: a tela explica no lugar do botão. Ele também não exclui a de outra pessoa, só bloqueia.

As cópias de segurança do banco podem guardar os dados por até 30 dias.

## O que fica guardado de quem erra

Para travar quem insiste, o app guarda por pouco tempo um resumo (hash) do endereço de rede de quem errou a senha ou abriu um link que não vale. Ele não guarda o endereço aberto, não liga o resumo a uma conta e não o escreve no log. **O resumo não é anônimo:** quem tiver o banco pode descobrir o endereço testando todos. Cada registro deixa de contar em 15 minutos e é apagado na primeira limpeza depois de 30 minutos, quando chega outra tentativa. Excluir a conta não apaga essas linhas, porque elas não têm ligação com ela.

## Se der errado

| O que aparece | O que fazer |
|---|---|
| "Este convite não vale mais" (usado, cancelado, trocado ou vencido) | Peça outro ao dono. Se você já criou a conta, toque em **Já tenho conta** |
| "Este convite é para outra pessoa" | O navegador está com outra conta aberta. **Sair e abrir o convite**, ou abra o link em uma janela anônima |
| "Este e-mail já tem conta. Nenhum convite foi gerado." | Se em **Pessoas** ela estiver com **Acesso bloqueado**, toque em **Desbloquear**. Se não, ela já pode entrar com a senha dela |
| "Este link não vale mais" (usado, trocado ou vencido, ou a conta foi bloqueada) | Peça um link novo ao dono. Se você já salvou a senha nova, entre com ela |
| "Senha nova salva. Você continua em outra conta." | O navegador está com outra conta aberta. Para usar a da senha nova, saia e entre com ela |
| "Não deu para confirmar", ao gerar o link de nova senha | Gere de novo: o anterior pode não valer |
| "Seu acesso está bloqueado", ao entrar | Fale com o dono. Essa tela só aparece para quem acerta a senha |
| "Não deu para confirmar", ao gerar o convite | Se o convite aparecer na lista, gere de novo para receber o link |
| "Foram muitas tentativas", ao entrar ou excluir a conta | Dez senhas erradas em 15 minutos, somando os dois lugares, travam o e-mail por 15 minutos. Ao entrar, 30 erros na mesma rede, em qualquer e-mail, travam a entrada por essa rede por 15 minutos. Espere, ou entre por outra rede |
| "Muitas tentativas", ao abrir um convite ou um link de nova senha | Dez links que não valem, em 15 minutos, travam essa rede por 15 minutos. O link certo continua valendo: espere e abra de novo |
| "Muitos pedidos ao mesmo tempo" | Espere alguns segundos e tente de novo |
| "Não deu para confirmar", ao excluir a conta | A conta ainda pode existir. Tente de novo |
