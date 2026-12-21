# Progress Tracker — AI Cloud Engineer

Single source of truth for the current state. Read this first when resuming work.

## Document Map
| Document | Purpose |
|---|---|
| `STRATEGY.md` | Market, competitors, positioning, business model, zero-budget plan, go-to-market, risks |
| `PROJECT.md` | Product definition: surfaces, modules, scope, journeys, metrics |
| `ARCHITECTURE.md` | Final tech stack and technical blueprint |
| `ROADMAP.md` | Staged build plan with proof gates |
| `SECURITY.md` | Security and AI-safety rules (§1.1 addendum takes precedence) |
| `standard/README.md` | Production Readiness Standard v0 (rule catalogue) |
| `research/` | Validation kit: interview guide, interviews log, repo corpus log |

## Strategic Direction (decided 2026-12-21)
- **Positioning:** "the production engineer for apps built with AI": Launch Check → Ship → Guard → Watch → On-Call.
- **Form factor:** one open-source engine with four surfaces: ACE Desktop (Tauri 2), CLI, MCP server, web/phone control plane. Monitoring runs in the user's own AWS account.
- **Zero-budget rule:** no ACE server and $0/month through Stage 3. The first server comes in Stage 4 on free tiers.
- **Business model:** free for checking, fixing and shipping. Paid for continuous operations (Pro $29, Team $99+, Business $499+).
- **MVP scope:** Next.js, Node, FastAPI; Postgres; AWS starter tier; GitHub Actions + OIDC.

## Repository Layout (current)
```text
.github/workflows/ci.yml   CI on Windows, macOS, Linux
packages/schemas           Zod schemas: AppModel, Service, EnvVar, Finding (+ tests)
packages/engine            detectService() skeleton detector (+ tests)
packages/cli               `ace` CLI: --help, --version, detect [path]
docs/                      all documentation; standard/ and research/
evals/corpus               fixture apps (empty; filled in Stage 1)
README.md, LICENSE (Apache-2.0), CONTRIBUTING.md
package.json, pnpm-workspace.yaml, turbo.json, tsconfig.base.json, biome.json
```
Git: branch `main` (active), branch `archive/prototype` (old Express/Mongo/React prototype, reference only).

## Stage 0 — Status
| Item | Status |
|---|---|
| Git repository, `.gitignore`, `.gitattributes` (LF) | ✅ Done |
| Prototype archived to `archive/prototype` and removed from `main` | ✅ Done |
| Prototype `.env` kept out of git and moved outside the project to `../_ace-prototype-secrets/.env` | ✅ Done |
| Monorepo: pnpm 12 (Corepack), Turborepo, TypeScript strict, Biome, Vitest | ✅ Done |
| `schemas`, `engine`, `cli` packages building, 7 tests passing | ✅ Done |
| CI workflow (3 OS) | ✅ Written; runs once the repo is pushed to GitHub |
| Production Readiness Standard v0 (25 rules, scoring, rule process) | ✅ Drafted |
| Interview guide + logs, corpus log, evals layout | ✅ Ready |
| 20 user interviews | 🟡 **Founder action** |
| 30+ repo corpus reviewed; rules re-ranked by frequency | 🟡 **Founder action** |
| Rotate the prototype's secrets | 🔴 **Founder action, urgent** |

**Stage 0 exit criteria:** engineering ✅. Validation needs the interviews and the corpus review. Stage 1 engineering can begin in parallel, but the rule priorities should follow the corpus results.

## Urgent: Secrets to Rotate
The old `backend/.env` held a **GitHub App private key, GitHub client secret, JWT secret and MongoDB URI**. They were never committed, but the private key's contents were displayed in a terminal session during cleanup. Treat them as exposed:
1. GitHub → Settings → Developer settings → GitHub Apps → your app → **revoke the private key** and generate a new one if you still need the app (the new architecture uses device-flow sign-in instead).
2. Regenerate the GitHub client secret.
3. Change the MongoDB user password.
4. Then delete `../_ace-prototype-secrets/`.

## Next Stage: Stage 1 — Launch Check (weeks 3–9)
Ready to start. First tasks:
1. Engine: workspace loader, monorepo detection, env-var usage detection, Python/FastAPI detection.
2. Rules engine plus the top ~10 rules from the corpus ranking, each with fixtures in `evals/corpus`.
3. `ace check` with terminal/JSON/SARIF/HTML output and score.
4. Fixers for the top rules (branch + PR).
5. `ace mcp` (MCP server) and `ace ui` (`packages/ui`, React + Tailwind + shadcn/ui).
6. Bun single-binary builds in CI and an npm publish setup.

## Development Notes
- pnpm is provided by Corepack: run `corepack enable pnpm` once, then `pnpm install` and `pnpm check`.
- `pnpm-workspace.yaml` allows only `esbuild` to run install scripts (pnpm 12 supply-chain policy).
