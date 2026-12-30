# AGENTS.md

These rules apply to every task in this project unless explicitly overridden.
Bias: caution over speed on non-trivial work. Use judgment on trivial tasks.
Factory rules and agent roles: `C:/personal-projects/ferramentalia/rules/` and `C:/personal-projects/ferramentalia/agents/`.

## Rule 1 — Think before coding
State assumptions explicitly. If uncertain, ask rather than guess.
Present multiple interpretations when ambiguity exists.
Push back when a simpler approach exists.
Stop when confused. Name what's unclear.

## Rule 2 — Simplicity first
Minimum code that solves the problem. Nothing speculative.
No features beyond what was asked. No abstractions for single-use code.
Test: would a senior engineer say this is overcomplicated? If yes, simplify.

## Rule 3 — Surgical changes
Touch only what you must. Clean up only your own mess.
Don't "improve" adjacent code, comments, or formatting.
Don't refactor what isn't broken. Match existing style.

## Rule 4 — Goal-driven execution
Define success criteria. Loop until verified.
Don't follow steps. Define success and iterate.
Strong success criteria let you loop independently.

## Rule 5 — Use the model only for judgment calls
Use the model for: classification, drafting, summarization, extraction, review.
Do NOT use it for: routing, retries, deterministic transforms.
If code, CI or a CLI can answer, they answer.

## Rule 6 — Keep context clean
One task per session. Switching tasks → write a short summary, start a fresh session from it.
Read only what the task needs. Search before reading whole files.
If the session gets long or you start repeating yourself, checkpoint (Rule 10) and restart.
Surface it. Do not silently degrade.

## Rule 7 — Surface conflicts, don't average them
If two patterns contradict, pick one (more recent / more tested).
Explain why. Flag the other for cleanup.
Don't blend conflicting patterns.

## Rule 8 — Read before you write
Before adding code, read exports, immediate callers, shared utilities.
"Looks orthogonal" is dangerous. If unsure why code is structured a way, ask.

## Rule 9 — Tests verify intent, not just behavior
Tests must encode WHY behavior matters, not just WHAT it does.
A test that can't fail when business logic changes is wrong.
Never delete a test.

## Rule 10 — Checkpoint after every significant step
Summarize what was done, what's verified, what's left.
Don't continue from a state you can't describe back.
If you lose track, stop and restate.

## Rule 11 — Match the codebase's conventions, even if you disagree
Conformance > taste inside the codebase.
If you genuinely think a convention is harmful, surface it. Don't fork silently.

## Rule 12 — Fail loud
"Completed" is wrong if anything was skipped silently.
"Tests pass" is wrong if any were skipped.
Default to surfacing uncertainty, not hiding it.

## Boundaries

| Agent | Writes | Never touches |
|---|---|---|
| Project Manager | PRD, specs, Jira | App code, tests, plans, merges |
| Architect | Plans, ADRs, DB/backend sketches | App code, tests, merges |
| Designer | `DESIGN.md`, UI mockups, UI review comments | App code, merges |
| Coder | App code, tests, `openapi.yaml` | Plans, ADRs, gate labels, merges, deploys |
| Tester | Test files only | App code, deleting tests |
| Reviewer | PR comments, `gate:review` | Any commit |
| Security | PR comments, `gate:security`, `risk:high` | Any commit |
| Documenter | `docs/` guides (not `openapi.yaml`, `DESIGN.md`, visuals) | App code, tests, specs, accepted ADRs |
| Merger | Merges, tags, releases | Any code |

## Project

- **Name:** AplicaAi (`aplica-ai` in repos, folders and packages)
- **Jira key:** APAI (https://projectsbgg.atlassian.net)
- **Repo:** C:\personal-projects\aplica-ai (github.com/bruggalvao/aplica-ai). Standalone project, not a fork; started from FastApply (MIT, credit kept in `LICENSE`)
- **Stack** (confirmed 2026-12-22, `docs/discovery/05-stack.md`):

  | Part | Choice | ADR |
  |---|---|---|
  | Portal (`frontend/`) | React 19 + TypeScript + Vite + Tailwind, PWA, on Vercel | [0001](adrs/0001-portal-react-pwa.md) |
  | API (`backend/`) | Go, on Vercel, same project as the portal | [0002](adrs/0002-api-go-na-vercel.md), [0013](adrs/0013-portal-e-api-no-mesmo-projeto.md) |
  | Database | PostgreSQL 18 on Neon, sqlc, goose migrations | [0003](adrs/0003-banco-postgres-neon.md), [0014](adrs/0014-migracao-separada-da-abertura.md) |
  | Search robot (`apply_automation/`) | Node.js 22+, on Render free | [0004](adrs/0004-robo-node-no-render.md) |
  | Search schedule | Hourly Vercel clock, times per person in the database | [0005](adrs/0005-agendamento-da-busca.md) |
  | Login | Own, email and password, invite only | [0006](adrs/0006-login-email-senha.md) |
  | Email | None in v1; the owner sends the reset link by hand | [0010](adrs/0010-v1-sem-email.md) |
  | Tests and publishing | GitHub Actions on every PR; publishing by hand | [0009](adrs/0009-testes-no-github-como-trava.md) |

- **UI:** yes
- **Release cadence:** weekly (change if needed)

### Commands

Run each in its own folder. Source: `README.md`, `backend/README.md`, `apply_automation/README.md`. Use Node 26, the version in the workflows. The API tests need PostgreSQL: run `docker compose up -d --wait database` in the root first.

| Purpose | Command |
|---|---|
| Install | `npm ci` (`frontend/`, `apply_automation/`); `npx playwright install chromium webkit` (`frontend/`, once, for the screen tests); Go modules download on build (`backend/`) |
| Dev server | `docker compose up --watch` (root: portal, API and DB) |
| Lint | `npm run lint` (`frontend/`, `apply_automation/`); `go vet ./...` and `golangci-lint run ./...` (`backend/`) |
| Format check | `npm run format:check` (`frontend/`, `apply_automation/`); `golangci-lint` covers `backend/` |
| Type check | `npm run typecheck` (`frontend/`, `apply_automation/`); `go build ./...` (`backend/`) |
| Unit + integration tests | `npm test` (`frontend/`, `apply_automation/`); `go test -race -cover ./...` (`backend/`) |
| Build | `npm run build` (`frontend/`) |
| Database migrations | `go run ./cmd/migrar` shows what is pending; add `--aplicar` to apply (`backend/`, needs `BANCO_URL_DIRETA`; steps in `docs/publicar.md`) |
| Generate queries (sqlc) | `docker run --rm -v "$(pwd):/src" -w /src sqlc/sqlc:1.31.1 generate` (`backend/`) |
| Coverage on changed lines | TODO |
| Mutation (changed files) | TODO |
| E2E (against a URL) | `npm run test:e2e` (`frontend/`; on the built site with the headers of `vercel.json`; desktop, iPhone on WebKit and Android, all simulated); outro endereço: `E2E_URL=<url> npm run test:e2e` |
| Security scan | `go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...` (`backend/`); TODO for Node |
| OpenAPI lint | TODO (contract in `backend/api/openapi.yaml`) |

### Project-specific rules
- Every new portal data store is reset in `esquecerDados()` (`frontend/src/estado/sessao.ts`), and personal data saved on the device has the account id in its key.
- The inherited code has its own conventions (Portuguese docs and messages). Rule 11 applies: match them. Code in `backend/internal/database/queries/*.go` is generated by sqlc: never edit by hand.
- Never commit `apply_automation/dados/` or any `.env`.
- GitHub Actions runs five checks on every PR and on `main`: `Portal`, `Telas do portal`, `API`, `Robô`, `Repositório`. `main` only accepts a PR with all five green and up to date, for the account owner too ([ADR 0009](adrs/0009-testes-no-github-como-trava.md)). Run the commands above for the folders you changed before opening the PR; the local result does not replace CI. Never add `paths` filters or skip conditions to these checks. Renaming one requires changing the branch protection in the same merge.
- The `Telas do portal` job runs in the official Playwright image, pinned by tag and digest in `.github/workflows/frontend.yml`. When `@playwright/test` changes, update the image to the same version in the same PR. Dependabot is not expected to do it. Until then the job downloads the matching browsers, but the Linux packages stay from the old image.
- Never publish to production without the user's OK. Nothing deploys to production automatically; turning that on needs its own task. The steps are in `docs/publicar.md`.
- Production never migrates on start. Run `backend/cmd/migrar` over the direct connection (never `-pooler`), on `dev` first, then `production`.
- Before each production release: green checks, a verified `pg_dump` outside the repo and a Neon snapshot.
- A migration must work with the previous app version. Production releases and database restores need the user's OK.
- The root `vercel.json` publishes the portal and the API in one Vercel project, at the same address: `/v1` goes to the API and the rest to the portal. It also sends the security headers and lets only `main` deploy: after changing a script inside `index.html` or `sem-internet.html`, update its hash there. Keep it free of outside addresses, and do not add another `vercel.json` in `frontend/` ([ADR 0013](adrs/0013-portal-e-api-no-mesmo-projeto.md)).
- Skipped tests are expected in `apply_automation/` without personal data in `dados/curriculos`: report the count, do not treat them as passed.
- Clean code and SOLID (user request, 2026-12-22): Architect, Coder and Reviewer read `.claude/skills/clean-code/SKILL.md` and `.claude/skills/clean-architecture/SKILL.md` (from wondelai/skills, MIT) before planning, writing or reviewing code. Rules 2, 3 and 11 and the idioms of Go and React win over them: no extra layers for single-use code, no refactor of untouched code.
- The OpenAPI contract lives at `backend/api/openapi.yaml`. This overrides the `docs/api/openapi.yaml` path in the factory's `rules/docs.md`.
- A PR that changes .github/, a test command or a test configuration is always risk:high, and Reviewer and Security confirm in the run logs that the tests really ran.