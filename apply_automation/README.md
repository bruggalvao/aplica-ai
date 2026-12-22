# AutoApply (core)

Núcleo da candidatura automática do FastApply. Só o motor: sem LP, sem plataforma, sem tracker e sem nenhum dado do usuário (respostas, currículo, sessões e tokens ficam em `dados/`, fora do git).

## O que tem

| Pasta                       | Faz                                                                                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vagas/vagas.mjs`           | Busca vagas remotas nos ATS (Ashby, Greenhouse, Lever, Workable, SmartRecruiters, Recruitee, Teamtailor), filtra, deduplica e grava o dia em `VAGAS_DIR` |
| `vagas/fontes/linkedin.mjs` | LinkedIn: busca pública e envio pela Candidatura simplificada (navegador logado)                                                                         |
| `vagas/fontes/gupy.mjs`     | Gupy: busca pela API pública e envio pelo navegador logado                                                                                               |
| `vagas/fontes/comum.mjs`    | Normalização de empresa, bloqueio e leitura de descrições                                                                                                |
| `vagas/candidatar.mjs`      | Lê o formulário da vaga, sugere respostas de `respostas.json`, valida e envia; trava contra envio duplicado; captcha assistido                           |
| `vagas/adiar.mjs`           | Lista de vagas adiadas (captcha, pergunta aberta) com as respostas prontas                                                                               |
| `curriculo/camaleao.mjs`    | Currículo camaleão: reescreve o `.tex` base para a vaga com um agente, valida que nada foi inventado (contra `fatos.txt`) e compila o PDF com o Tectonic |
| `navegador/`                | `nav`: agent-browser com perfil persistente do Chrome por serviço; `tela-*`: tela remota (noVNC) para login e captcha                                    |
| `AGENTS.md`                 | Como trabalhar no robô: peças, comandos, rotina de busca e de candidatura e as regras do produto                                                         |
| `docs/`                     | Notas do currículo camaleão e do navegador                                                                                                               |

## Rodar

Requisitos: Node 22+, [agent-browser](https://github.com/vercel-labs/agent-browser) + Chromium, [Tectonic](https://tectonic-typesetting.github.io/) e um agente de código no PATH (`claude` por padrão).

```sh
npm install             # ferramentas de desenvolvimento
cp .env.example .env    # ajuste os caminhos
npm test                # 121 testes; os 14 do camaleão só rodam quando houver dados/curriculos
node vagas/vagas.mjs buscar --dias 3 --limite 20
node vagas/candidatar.mjs envios
```

Dados do usuário em `dados/` (ignorado pelo git): `curriculos/base/*.tex`, `curriculos/fatos.txt`, `vagas/respostas.json`, `vagas/bloqueadas.json`, `vagas/cargos.json` e os perfis do navegador em `perfis/`.

## Sua configuração

Nada de uma pessoa fica no código: as regras são suas e moram em `VAGAS_DIR` (`./dados/vagas` no `.env.example`) e no `.env`.

| O quê                                 | Onde                                                    | Sem configurar                                                  |
| ------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------- |
| Empresas bloqueadas                   | `bloqueadas.json` (modelo em `bloqueadas.exemplo.json`) | Nenhuma empresa bloqueada                                       |
| Cargos e termos de busca              | `cargos.json` (modelo em `cargos.exemplo.json`)         | Padrão de desenvolvimento de software (backend, full stack, IA) |
| Nome do PDF anexado                   | `CURRICULO_PDF_NOME`                                    | `Resume.pdf`                                                    |
| Agente do camaleão                    | `CAMALEAO_AGENTE` e `CAMALEAO_AGENTE_ARGS`              | Claude Code (`CLAUDE_BIN`, `CAMALEAO_MODELO`)                   |
| Ferramentas obrigatórias no currículo | `CAMALEAO_FERRAMENTAS`                                  | Nenhuma                                                         |

- `bloqueadas.json` é uma lista de nomes ou slugs (`["empresa-onde-trabalho"]`). Vale em todas as fontes e de novo na página, logo antes do clique final. Grafia não importa: `Acme Tech`, `ACME-TECH` e `acmetech` são a mesma.
- `cargos.json` tem `cargos` (o que buscar, em qualquer idioma) e `fora` (o que descartar, opcional). Os cargos viram os termos de busca do LinkedIn, da Gupy e da descoberta de empresas, e o filtro do título.
- Arquivo quebrado (JSON inválido, lista vazia) para o robô com uma mensagem dizendo o que corrigir: ele nunca segue em silêncio com regras que você não escolheu.

## Herdado do uso pessoal (a generalizar)

- Captcha assistido e aviso usam SSH para um host (`AUTOAPPLY_SSH_HOST`); no local, trocar por abrir o navegador visível.
