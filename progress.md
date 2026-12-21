# Progress Tracker — AI Cloud Engineer

Single source of truth for the current state. Read this first when resuming work.

## Document Map
| Document | Purpose |
|---|---|
| `STRATEGY.md` | Market, competitors, positioning, business model, go-to-market, risks |
| `PROJECT.md` | Product definition: surfaces, modules, scope, journeys, metrics |
| `ARCHITECTURE.md` | Final tech stack and technical blueprint (chosen from scratch) |
| `ROADMAP.md` | Staged build plan with proof gates |
| `SECURITY.md` | Security and AI-safety rules (non-negotiable; §1.1 addendum takes precedence) |

## Strategic Direction (decided 2026-12-21)
- **Positioning:** "the production engineer for apps built with AI": Launch Check → Ship → Guard → Watch → On-Call.
- **Form factor:** one open-source engine with four surfaces: **ACE Desktop (Tauri 2)**, **CLI**, **MCP server** for AI coding agents, and a **web/phone control plane**. Monitoring runs in the user's own AWS account. No server-side code handling.
- **Delivery order:** CLI + MCP + `ace ui` (Stage 1) → Desktop beta (Stage 2) → Ship (Stage 3) → Watch/On-Call + billing (Stage 4).
- **Business model:** free forever for checking, fixing and shipping (~$0 cost to us). Paid for continuous operations (Pro $29, Team $99+, Business $499+).
- **MVP scope:** Next.js, Node, FastAPI; Postgres; AWS starter tier; GitHub Actions + OIDC.
- **Zero-budget rule:** Stages 0–3 run with **no ACE server and $0/month**. Everything runs on the user's computer, GitHub and AWS. Distribution is via GitHub Releases, npm and GitHub/Cloudflare Pages. Desktop betas ship unsigned. The first server (control plane) comes in Stage 4 on free tiers. See `STRATEGY.md §8.1`, `ARCHITECTURE.md §12`.

## Final Tech Stack (summary — details in `ARCHITECTURE.md §2`)
- **Engine/CLI/MCP:** TypeScript, compiled to single binaries with Bun; Zod schemas; tree-sitter; MCP TypeScript SDK; OpenTofu; AWS SDK v3; OS keychain.
- **Desktop:** Tauri 2 + React 19 + Vite + Tailwind v4 + shadcn/ui + TanStack Router/Query; engine as a sidecar over JSON-RPC.
- **Control plane:** Hono (Node) + PostgreSQL (Neon) + Drizzle + pg-boss + Better Auth + Stripe + AWS KMS signing; web SPA/PWA on the shared UI package.
- **User cloud:** OpenTofu modules, GitHub Action, Lambda + EventBridge Runner.
- **Repo:** pnpm + Turborepo, Biome, Vitest, Playwright.

## Existing Prototype
`backend/` (Express + MongoDB) and `frontend/` (React + Vite) are **frozen as reference only**. They will not be extended. Known issues, kept for the record: command injection in `gitService.js`, server-side cloning, a key-file secret store, an always-NAT infra planner, root-only scanning. `backend/.env` is in the working tree, there is no git history, and any real secrets in it must be rotated.

## Current Stage
**Stage 0 — Reset & Validate** (`ROADMAP.md §3`). Nothing started.

## Next Actions
1. `git init`; keep `.env` out of git and rotate any real secrets; move the prototype to an `archive/prototype` branch.
2. Run 20 user interviews (include questions on desktop app vs terminal preference). Collect 30 AI-built repos and catalog their production issues.
3. Draft Production Readiness Standard v0 (top 25 rules).
4. Scaffold the monorepo (`ARCHITECTURE.md §10`): `packages/schemas`, `packages/engine`, `packages/cli`, `packages/ui`.
