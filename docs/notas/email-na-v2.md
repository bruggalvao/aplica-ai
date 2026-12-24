# E-mail: fica para a v2

Decidido em 24/12/2026. Na v1 o app não envia e-mail: o dono gera o link de nova senha e manda para a pessoa.

## O que entra na v2

- "Esqueci minha senha" envia o link por e-mail (spec 001, C11 e C12).
- Aviso ao dono por e-mail quando a busca de vagas falhar (ADR 0005).

## O que já foi pensado

- **Gmail do projeto:** precisa ligar a verificação em 2 etapas para criar a senha de app (ADR 0007).
- **Brevo (serviço de envio grátis):** não pede as 2 etapas do Gmail. Sem domínio próprio, o remetente é trocado por um endereço da Brevo e a mensagem pode cair no spam.
- **Domínio próprio:** resolve o remetente, mas é pago.
- O plano original da APAI-15, com envio por SMTP, está em `docs/notas/email-plano-original-apai-15.md`, ainda só na pasta do projeto, e serve de ponto de partida.
