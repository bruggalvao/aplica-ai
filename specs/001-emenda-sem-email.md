# Emenda à spec 001: v1 sem envio de e-mail

Status: Approved (2026-12-24, by user) · Vale por cima da [spec 001](001-acesso-por-convite.md) · Levar para a spec 001 no PR da APAI-15

Palavras do usuário: "beleza vamos deixar sem e-mail na v1 e continuo gerando o link, anota para isso entrar na v2."

## O que muda na v1

O app não envia nenhum e-mail. Quem gera o link de nova senha é o dono.

| Critério | Na v1 |
|---|---|
| C11 (pedir nova senha) | "Esqueci minha senha" não tem formulário. A tela diz: "Peça um link novo para quem te convidou. Ele vale por 1 hora e uma vez só." O texto é o mesmo para qualquer pessoa |
| C12 (e-mail com link) | Vai para a v2. O link continua valendo 1 hora e uma vez só |
| C13 (link gerado pelo dono) | Vira o caminho normal: o dono gera o link em Convidados, copia e manda |
| C14 (senha nova encerra as sessões) | Sem mudança |
| Novo C22 (senha do dono) | Dado o dono sem a senha, quando usa o código secreto de emergência guardado na configuração do servidor, então cria uma senha nova. Sem o código configurado, esse caminho não existe |

Bloqueio sem mudança: pessoa bloqueada não recebe link, e bloquear apaga os links dela.

O caso "e-mail de recuperação falha ao enviar" vai junto para a v2.

## Outros documentos

- PRD: recuperação de senha na v1 é pelo link do dono. A falha na busca fica registrada e aparece no app, sem e-mail.
- ADR 0007 (Gmail) fica adiado para a v2: registrar em um ADR novo.
- O que fica para a v2: [docs/notas/email-na-v2.md](../docs/notas/email-na-v2.md).
