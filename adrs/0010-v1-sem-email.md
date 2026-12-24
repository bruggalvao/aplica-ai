# ADR 0010 — V1 sem envio de e-mail

Status: Accepted · Date: 2026-12-24 · Jira: APAI-15 · Adia para a v2: [0007](0007-email-gmail-smtp.md)

## Context
- O Gmail só cria a senha de app com a verificação em duas etapas ligada, e o usuário não quer ligá-la agora.
- Sem domínio próprio, os serviços de envio grátis trocam o remetente, e a mensagem pode cair no spam.
- São poucas pessoas, todas convidadas pelo dono, que já manda o convite à mão.
- Sem e-mail, o dono que esquece a senha não tem quem gere o link dele.
- O usuário decidiu em 2026-12-24: a v1 sai sem e-mail, com o link gerado pelo dono.

## Options
**Nova senha**

| Option | Pros | Cons |
|---|---|---|
| Link gerado pelo dono | Pronto para usar, grátis, sem conta nem senha de terceiros | Depende de o dono estar disponível |
| Gmail por SMTP (0007) | A pessoa resolve sozinha | Exige as duas etapas e uma senha com acesso amplo à conta |
| Serviço de envio sem domínio | Dispensa o Gmail | Pode cair no spam |

**Senha do dono**

| Option | Pros | Cons |
|---|---|---|
| Código de emergência próprio, na configuração do servidor | Desligado por padrão, usa a mesma tela, só quem controla o servidor consegue | Exige mexer na configuração e reiniciar |
| Reaproveitar `DONO_CODIGO` | Uma variável a menos | A spec diz que ele morre quando o dono existe (C20). Um código esquecido no servidor passaria a abrir a conta |
| Mexer direto no banco | Nenhum código novo | Fácil de errar, e com dados reais do outro lado |

## Decision
Na v1, o app não envia nenhum e-mail.

- **Convidado:** o dono gera o link de nova senha em Convidados e manda. Vale 1 hora e uma vez só.
- **Dono:** `DONO_CODIGO_SENHA`, uma variável separada e vazia por padrão, permite criar uma senha nova. Cada código funciona uma vez.
- **Falha na busca de vagas:** fica registrada e aparece no app.

O 0007 fica adiado, não descartado. A v2 (APAI-32) decide de novo como enviar.

## Consequences
**Fica mais fácil**
- Nenhuma senha de e-mail para guardar, e a primeira publicação não depende do Gmail.
- Não existe rota pública que receba um e-mail para recuperar a senha. Some um caminho para descobrir quem tem conta.
- Se a API precisar ir para o Render, as portas de e-mail bloqueadas lá deixam de ser problema.

**Fica mais difícil**
- Quem esquece a senha espera o dono responder.
- O dono só descobre uma falha na busca quando abre o app.
- Quem tiver o código de emergência antes do uso toma a conta do dono. Por isso ele é longo, funciona uma vez e sai da configuração logo depois.

**O que muda em decisões anteriores**
- [0005](0005-agendamento-da-busca.md): o aviso de falha por e-mail vai para a v2. O resto vale.
- [0006](0006-login-email-senha.md): a resposta igual para todos no pedido de nova senha perde o objeto, porque não há pedido. O resto vale.
- [0002](0002-api-go-na-vercel.md): o teste na Vercel não inclui mais o envio de e-mail. O resto vale.
