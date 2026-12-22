export const TEX_EXEMPLO = String.raw`\documentclass[11pt]{article}
\input{glyphtounicode}
\pdfgentounicode=1
\usepackage[hidelinks]{hyperref}

\begin{document}

\begin{center}
  {\LARGE Alex Moreira} \\
  Software Engineer, Backend e IA \\
  alex@exemplo.dev | +55 11 95555-0142 | \href{https://github.com/exemplo}{github.com/exemplo}
\end{center}

\section{Resumo}
Engenheiro de software com foco em APIs, dados e agentes de IA em
produção. Gosto de pegar um problema do começo ao fim: desenho,
código, deploy e monitoramento.

\section{Experiência}
\textbf{Software Engineer, Norte Digital} \hfill 2024 -- hoje
\begin{itemize}
  \item Criei um agente de atendimento com Python, LangChain e RAG que
        resolve 62\% dos chamados sem uma pessoa.
  \item Reduzi o tempo de resposta da API de 900 ms para 180 ms com
        cache em Redis e índices no PostgreSQL.
  \item Montei a esteira de deploy com Docker e GitHub Actions na AWS.
  \item Escrevi testes de integração para os fluxos de pagamento.
\end{itemize}

\textbf{Desenvolvedor Full Stack, Grupo Aurora} \hfill 2022 -- 2024
\begin{itemize}
  \item Desenvolvi APIs em .NET e C\# usadas por 40 lojas da rede.
  \item Fiz o painel de vendas em React e TypeScript.
  \item Migrei relatórios manuais para rotinas automáticas.
\end{itemize}

\section{Formação}
Análise e Desenvolvimento de Sistemas, 2021 -- 2024

\section{Habilidades}
Python, TypeScript, .NET, React, Node.js, PostgreSQL, Redis, Docker,
AWS, LangChain, RAG, Git

\end{document}
`
