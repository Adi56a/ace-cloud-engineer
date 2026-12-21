# Progress Tracker — AI Cloud Engineer

Single source of truth for the current state. Read this first when resuming work.

## Document Map

| Document             | Purpose                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------- |
| `STRATEGY.md`        | Market, competitors, positioning, business model, zero-budget plan, go-to-market, risks |
| `PROJECT.md`         | Product definition: surfaces, modules, scope, journeys, metrics                         |
| `ARCHITECTURE.md`    | Final tech stack and technical blueprint                                                |
| `ROADMAP.md`         | Staged build plan with proof gates                                                      |
| `SECURITY.md`        | Security and AI-safety rules (§1.1 addendum takes precedence)                           |
| `standard/README.md` | Production Readiness Standard v0 (rule catalogue)                                       |
| `research/`          | Validation kit: interview guide, interviews log, repo corpus log                        |

## Strategic Direction (decided 2026-12-21)

- **Positioning:** "the production engineer for apps built with AI": Launch Check → Ship → Guard → Watch → On-Call.
- **Form factor:** one open-source engine with four surfaces: ACE Desktop (Tauri 2), CLI, MCP server, web/phone control plane. Monitoring runs in the user's own AWS account.
- **Zero-budget rule:** no ACE server and $0/month through Stage 3. The first server comes in Stage 4 on free tiers.
- **Business model:** free for checking, fixing and shipping. Paid for continuous operations (Pro $29, Team $99+, Business $499+).
- **MVP scope:** Next.js, Node, FastAPI; Postgres; AWS starter tier; GitHub Actions + OIDC.

## Repository Layout (current)

```text
.github/workflows/ci.yml   CI on Windows/macOS/Linux + standalone binaries (5 platforms)
packages/schemas           Zod schemas: AppModel, Service, EnvVar, Finding, CheckReport
packages/engine            workspace loader, detectors, 11 rules, score, fixer, reports
packages/cli               `ace` CLI: check, fix, explain, detect, ui, mcp
packages/ui                React + Tailwind visual interface (served by `ace ui`)
docs/                      all documentation; standard/ and research/
evals/corpus               5 fixture apps with expected findings
.aceignore                 keeps ACE from scanning its own insecure fixtures
README.md, LICENSE (Apache-2.0), CONTRIBUTING.md
```
Git: branch `main` (active), branch `archive/prototype` (old prototype, reference only).

## Stage 0 — Status

| Item                                                                                               | Status                                             |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Git repository, `.gitignore`, `.gitattributes` (LF)                                                | ✅ Done                                            |
| Prototype archived to `archive/prototype` and removed from `main`                                  | ✅ Done                                            |
| Prototype `.env` kept out of git and moved outside the project to `../_ace-prototype-secrets/.env` | ✅ Done                                            |
| Monorepo: pnpm 12 (Corepack), Turborepo, TypeScript strict, Biome, Vitest                          | ✅ Done                                            |
| `schemas`, `engine`, `cli` packages building, 7 tests passing                                      | ✅ Done                                            |
| CI workflow (3 OS)                                                                                 | ✅ Written; runs once the repo is pushed to GitHub |
| Production Readiness Standard v0 (25 rules, scoring, rule process)                                 | ✅ Drafted                                         |
| Interview guide + logs, corpus log, evals layout                                                   | ✅ Ready                                           |
| 20 user interviews                                                                                 | 🟡 **Founder action**                              |
| 30+ repo corpus reviewed; rules re-ranked by frequency                                             | 🟡 **Founder action**                              |
| Rotate the prototype's secrets                                                                     | 🔴 **Founder action, urgent**                      |

**Stage 0 exit criteria:** engineering ✅. Validation needs the interviews and the corpus review. Stage 1 engineering can begin in parallel, but the rule priorities should follow the corpus results.

## Urgent: Secrets to Rotate

The old `backend/.env` held a **GitHub App private key, GitHub client secret, JWT secret and MongoDB URI**. They were never committed, but the private key's contents were displayed in a terminal session during cleanup. Treat them as exposed:

1. GitHub → Settings → Developer settings → GitHub Apps → your app → **revoke the private key** and generate a new one if you still need the app (the new architecture uses device-flow sign-in instead).
2. Regenerate the GitHub client secret.
3. Change the MongoDB user password.
4. Then delete `../_ace-prototype-secrets/`.

## Stage 1 — Launch Check: Status

**Current stage: Stage 1, core engineering done. Not yet launched publicly.**

| Item                                                                                                                                                                                                     | Status                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Engine: workspace loader (.gitignore, `.aceignore`, no symlinks, size caps)                                                                                                                              | ✅                               |
| Detection: Next.js, Node (Express/Fastify/Koa/Hono/Nest), Vite static, FastAPI/Python; monorepos (pnpm/npm/yarn workspaces, `apps/*`, `frontend/`+`backend/`); env vars, ports, health routes, databases | ✅                               |
| 11 rules (SEC-001/002/003/007/009, CFG-001/002/003/005, REL-001/005), 5 auto-fixable                                                                                                                     | ✅                               |
| Score + per-pillar scores (formula in `standard/README.md`)                                                                                                                                              | ✅                               |
| Reports: terminal, JSON, SARIF 2.1.0, self-contained HTML                                                                                                                                                | ✅                               |
| `ace fix`: diff preview, `--apply`, `--branch`, `--pr` (needs `gh`); refuses stale files and unsafe paths                                                                                                | ✅                               |
| `ace ui`: local visual interface; verified in a browser (scan → preview → apply → rescan)                                                                                                                | ✅                               |
| `ace mcp`: 4 read-only tools; verified over stdio                                                                                                                                                        | ✅                               |
| Standalone binaries (Bun) in CI; Windows binary tested locally, including `ace ui`                                                                                                                       | ✅ (~160 MB, see note)           |
| Tests: 19 passing (5 eval fixtures + auto-fix verification, scoring, fixer safety, schemas)                                                                                                              | ✅                               |
| Grow to 25+ rules, ranked by the repo corpus                                                                                                                                                             | ⏳ Needs corpus (founder action) |
| OSV dependency audit, client-bundle secret scan, AST-based analysis                                                                                                                                      | ⏳                               |
| AI explanations via BYO key / Ollama                                                                                                                                                                     | ⏳                               |
| Publish: push to GitHub, npm package, MCP registry listing, docs site, badge                                                                                                                             | ⏳ Founder action (accounts)     |
| Proof gate: 500 weekly scans, 20% fix activation                                                                                                                                                         | ⏳ After launch                  |

**Known limitations**

- Analysis is lexical (regex-based), not AST-based, so expect some false positives and negatives. Use `.aceignore` to skip paths.
- The Bun binary embeds the runtime (~160 MB on Windows). Acceptable for CLI downloads; it must shrink before the desktop app ships.
- `ace fix --pr` needs the GitHub CLI (`gh`) and a configured `origin` remote.

## Next Stage: Stage 2 — ACE Desktop Beta + Guard

Can start now. Stage 1's open items (more rules, OSV, launch) continue in parallel:

1. `apps/desktop`: Tauri 2 shell around `packages/ui`, with the engine as a sidecar. First, cut the sidecar size.
2. `packages/action`: `ace-guard` GitHub Action (PR comments, SARIF upload, score delta).
3. Publish Stage 1: GitHub repo, npm `ace` package (name availability to be checked), MCP registry, landing page on GitHub Pages.

## Development Notes

- pnpm is provided by Corepack: run `corepack enable pnpm` once, then `pnpm install` and `pnpm check`.
- Try it: `pnpm build`, then `node packages/cli/dist/index.js check evals/corpus/next-leaky` or `... ui evals/corpus/next-leaky`.
- Use in Claude Code: `claude mcp add ace -- node <repo>/packages/cli/dist/index.js mcp`.
- `pnpm-workspace.yaml` allows only `esbuild` to run install scripts (pnpm 12 supply-chain policy).
