# Discovery 04 — Dados e integrações

Lead: Project Manager · Date: 2026-12-22 · Status: Confirmed by user (2026-12-22)

## Decisions
- Entidades: contas, convites, perfis, vagas, marcações e notas pessoais (1 a 10, opcional).
- Perfil: cargos, nível, cidade e remoto/híbrido/presencial. Sem currículo, CPF ou telefone na v1 (o currículo entra com o currículo adaptado, entrega 3).
- Privacidade: cada pessoa vê só o que é dela; a senha é guardada como hash (ninguém consegue ler).
- O dono vê dos convidados só o e-mail e se a pessoa está bloqueada.
- "Excluir minha conta" no Perfil apaga tudo na hora; bloquear só impede de entrar e mantém os dados.
- Retenção: vaga sem marcação nem nota sai em 30 dias; candidaturas, entrevistas e avaliadas ficam; descartadas somem da tela e não voltam.
- Serviços externos: LinkedIn, Gupy e sites de vagas das empresas (sem login); Gmail do projeto para recuperar senha.
- Importar e exportar: nada na v1.
- Sem nota por IA na v1: nenhum dado pessoal vai para serviço de IA.
- O cadastro mostra um aviso de privacidade curto (2026-12-22).

## Open questions
None

## Ajustes técnicos (revisão do Architect, 2026-12-22)
- A vaga é uma só para todos; marcação e nota são de cada pessoa. A vaga só sai após 30 dias se ninguém marcou nem avaliou.
- Descartadas e vencidas: guardar só o identificador, para a busca não trazê-las de volta.
- Candidatura guarda uma cópia da vaga; a tabela atual aceita só 5 plataformas e precisa aceitar as demais.
- Entidades a mais: sessões, pedidos de nova senha (uso único, com validade), histórico das buscas, empresas monitoradas e marca de dono.
- "Excluir minha conta" apaga também sessões, convites e pedidos de senha; o dono não se exclui sem passar o papel. Cópias de segurança do banco podem durar algumas horas.
- Antes de publicar (decisão do usuário, 2026-12-22): tudo aponta para a infra nova, sem estrutura antiga. `frontend/vercel.json` ainda aponta para o servidor do FastApply na Railway, e há outras referências antigas no código. O crédito no `LICENSE` fica.

## Skipped
None
