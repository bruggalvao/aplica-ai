# Currículo camaleão

Gera, para cada vaga, um currículo em LaTeX adaptado aos requisitos dela, só com fatos verdadeiros, e compila o PDF que vai na candidatura. O original nunca é reescrito: cada vaga ganha o próprio arquivo.

## Peças

- Script: `curriculo/camaleao.mjs` (testes em `camaleao.test.mjs`; uso no cabeçalho). Comandos: `sincronizar`, `gerar <id>`, `fila --paralelo N`, `pdf <id>`, `validar <arquivo.tex>`, `distancia <id>`, `testar <descricao.txt> --titulo X`.
- Base: `CURRICULO_DIR/base/` (`preamble.tex`, `resume-en.tex`, `resume-ptbr.tex`). O `sincronizar` copia de um repositório git (`CURRICULO_REPO`), se a pessoa usar um.
- Fatos: `CURRICULO_DIR/fatos.txt`, o que é verdade além do currículo (projetos, certificações, tecnologias). É o limite do que o currículo pode dizer.
- Camaleões: `CURRICULO_DIR/camaleoes/<ats>-<empresa>-<id>.tex`, um por vaga, com a vaga no cabeçalho. PDF em `CURRICULO_PDF_DIR/<mesmo nome>/<CURRICULO_PDF_NOME>` (padrão `Resume.pdf`).
- LaTeX: Tectonic (`TECTONIC_BIN`, cache em `TECTONIC_CACHE_DIR`).
- Agente: Claude Code por padrão (`claude -p`, sem ferramentas, modelo em `CAMALEAO_MODELO`). Outro agente com `CAMALEAO_AGENTE` e os argumentos em `CAMALEAO_AGENTE_ARGS` (lista JSON): ele recebe o prompt na entrada padrão e devolve o `.tex` na saída. Até 2 tentativas por vaga.

## Travas

- Empresas, cargos, datas e formação idênticos ao base (as linhas com `\hfill` de Experience e Education).
- Todo termo em negrito ou na tabela de skills e todo número precisam existir no base ou nos fatos; nenhum tempo de experiência em anos ("N years"), nem o real.
- Distância (`perto`/`esticada`/`longe`) só informa: nenhuma vaga é pulada por stack ou anos. Os anos da pessoa vêm de `CAMALEAO_ANOS_EXPERIENCIA`.
- Com `CAMALEAO_FERRAMENTAS` (ex.: `Claude Code, Codex`), a tabela de skills sempre tem a linha de ferramentas agênticas com essas ferramentas em negrito. Sem a variável, nenhuma é obrigatória.
- Mesmas seções do base (mais "Certifications"), mesmo preâmbulo, compila e não passa das páginas do base.

## Cuidados

- O PDF tem e-mail e telefone da pessoa: fica em `dados/`, nunca no git nem em lugar público.
- Fato novo entra em `fatos.txt` só se for verdade, nunca por causa de uma vaga.
