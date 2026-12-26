# Production Readiness Standard — v0 (draft)

The rule catalogue that `ace check` enforces. **Status: v0.2. All 25 rules implemented (marked ✅).** The rules below come from known failure patterns in AI-built apps. Each rule is checked against the repo corpus (`docs/research/corpus-log.md`) and re-ranked by how often it actually appears. Rules that never appear are dropped, and new ones are added.

## Conventions

- **ID:** `ACE-<PILLAR>-<NNN>`. Pillars: `SEC` security, `CFG` configuration, `REL` reliability, `OBS` observability, `CST` cost.
- **Severity:** `critical` (exploitable or certain outage), `high`, `medium`, `low`, `info`.
- **Fix:** `auto` = deterministic fix PR; `guided` = step-by-step instructions; `none` = explanation only.
- **Stacks:** `next` Next.js, `node` Node/Express/Fastify, `vite` Vite/React static, `py` FastAPI, `*` all.

## Rules v0

| ID             | Rule                                                                                                              | Sev      | Stacks         | Fix                                     | Detection approach                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------- | -------- | -------------- | --------------------------------------- | ----------------------------------------------------- |
| ✅ ACE-SEC-001 | Secret committed to the repository (API keys, private keys, DB URLs with passwords)                               | critical | *              | guided (rotate + remove + history note) | Provider patterns + entropy over tracked files        |
| ✅ ACE-SEC-002 | Server-only secret exposed to the browser (`NEXT_PUBLIC_*`/`VITE_*` holding secret keys; secret in client bundle) | critical | next, vite     | guided (move to server route)           | Env-var name/value classification + built bundle scan |
| ✅ ACE-SEC-003 | LLM / payment API called directly from client code with a secret key                                              | critical | next, vite     | guided (proxy through server route)     | AST: SDK import in client component/module            |
| ✅ ACE-SEC-004 | Supabase table without Row Level Security, or service-role key used client-side                                   | critical | *              | guided (SQL migration)                  | Migrations/SQL parse; key usage location              |
| ✅ ACE-SEC-005 | Firebase rules allow public read/write                                                                            | critical | *              | guided                                  | Parse `firestore.rules` / `database.rules.json`       |
| ✅ ACE-SEC-006 | API route performs writes without any authentication check                                                        | high     | next, node, py | guided                                  | AST: handler without auth call/middleware             |
| ✅ ACE-SEC-007 | CORS allows any origin together with credentials                                                                  | high     | node, py       | auto                                    | Config/AST                                            |
| ✅ ACE-SEC-008 | Dependency with known critical/high vulnerability                                                                 | high     | *              | guided                                  | Lockfile → OSV (only with `--online`)                 |
| ✅ ACE-SEC-009 | `.env` file not ignored by git                                                                                    | high     | *              | auto (`.gitignore` entry)               | `.gitignore` check                                    |
| ✅ ACE-SEC-010 | No rate limiting on auth or AI-calling endpoints                                                                  | medium   | next, node, py | guided                                  | AST: expensive/auth routes without limiter            |
| ✅ ACE-CFG-001 | Env var used in code but missing from `.env.example` / docs                                                       | high     | *              | auto (generate `.env.example`)          | AST env-var usage vs example file                     |
| ✅ ACE-CFG-002 | Hardcoded `localhost` / `127.0.0.1` URL in production code paths                                                  | high     | *              | guided                                  | AST string literals outside tests/config              |
| ✅ ACE-CFG-003 | Start command runs a dev server (`next dev`, `vite`, `nodemon`, `--reload`)                                       | high     | *              | auto                                    | `package.json` scripts / Procfile / Dockerfile        |
| ✅ ACE-CFG-004 | Server does not read `PORT` from environment                                                                      | medium   | node, py       | auto                                    | AST listen/uvicorn call                               |
| ✅ ACE-CFG-005 | Runtime version not pinned (`engines`, `.nvmrc`, `python_requires`)                                               | low      | *              | auto                                    | Manifest check                                        |
| ✅ ACE-CFG-006 | Build-time vs runtime env confusion (public env var read on server expecting runtime change)                      | medium   | next, vite     | guided                                  | Env-var usage analysis                                |
| ✅ ACE-REL-001 | No health-check endpoint                                                                                          | medium   | next, node, py | auto (add `/api/health`)                | Route discovery                                       |
| ✅ ACE-REL-002 | Database schema changes without a migration tool                                                                  | high     | *              | guided                                  | ORM/migration folder detection                        |
| ✅ ACE-REL-003 | Unhandled promise rejections / no global error handler                                                            | medium   | node           | guided                                  | AST                                                   |
| ✅ ACE-REL-004 | No graceful shutdown on SIGTERM                                                                                   | low      | node, py       | guided                                  | AST                                                   |
| ✅ ACE-REL-005 | Lockfile missing or out of sync with manifest                                                                     | medium   | *              | guided                                  | File presence + manifest diff                         |
| ✅ ACE-OBS-001 | Errors swallowed (empty `catch`, `except: pass`)                                                                  | medium   | *              | none                                    | AST                                                   |
| ✅ ACE-OBS-002 | No structured logging or error-tracking hook                                                                      | low      | *              | guided                                  | Dependency + AST                                      |
| ✅ ACE-CST-001 | LLM calls without max tokens, timeouts or usage limits                                                            | medium   | *              | guided                                  | AST on SDK calls                                      |
| ✅ ACE-CST-002 | Unbounded loops/recursion calling paid APIs or external services                                                  | medium   | *              | none                                    | AST heuristics                                        |

## Scoring (v0 proposal)

Start at 100. Subtract per open finding: critical 25, high 10, medium 4, low 1 (each rule counts at most twice). Minimum 0. Any open critical finding caps the score at 59 so that it can't show as "ready".

## Process for adding a rule

1. Evidence: the problem appears in at least 2 corpus repos or in a public incident.
2. Fixture: a minimal failing example and a passing example in `evals/corpus`.
3. False-positive check against the corpus.
4. Plain-language explanation reviewed for non-experts.

## Implementation notes (v0.2)

- JavaScript and TypeScript rules that need structure use a real syntax tree (`@babel/parser`, `packages/engine/src/ast.ts`). It was chosen over tree-sitter because it is plain JavaScript: no native or WASM files in the standalone binaries. Python, SQL and Firebase rules are still text-based.
- When a rule cannot see enough to be sure, it stays silent. Example: `ACE-SEC-006` accepts any sign of a login check, so it misses weak checks. The optional AI review covers part of that gap.
- `ACE-SEC-002` also scans finished builds (`.next/static`, `out`, `dist`, `build`) for provider keys and for the private values in local `.env` files.
- `ACE-SEC-008` is off by default because it needs the internet. It sends package names and versions to osv.dev, never code. Development-only packages are left out for npm lockfiles; other formats do not mark them.
- `ACE-CFG-002` only scans deployable services, so local tools and libraries that use localhost on purpose are not flagged.
- Auto-fixable: `ACE-SEC-009` (.gitignore), `ACE-CFG-001` (.env.example), `ACE-CFG-003` (start scripts), `ACE-CFG-004` (Node port), `ACE-CFG-005` (.nvmrc / .python-version), `ACE-REL-001` (Next.js App Router health route).
- Paths in a project's `.aceignore` (gitignore syntax) are skipped. One finding can be silenced with `// ace-ignore <RULE-ID> <reason>` on its line or the line above.
