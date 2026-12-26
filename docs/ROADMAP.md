# AI CLOUD ENGINEER — ROADMAP

> Build order, sized for a solo founder / very small team. Each stage ends with a **proof gate**: a measurable result that must be reached before the next stage gets serious investment. Strategy rationale: `STRATEGY.md`.

---

## 1. Roadmap Principles

1. **Ship something useful to strangers within 6 weeks.** Launch Check alone is a product.
2. **Validate before building the expensive parts.** Ship and On-Call are hard; build them only after people use and value Launch Check.
3. **One stack done perfectly beats five done badly.** Next.js + Postgres first, then Node API, then FastAPI.
4. **Safety work is never deferred.** Approvals, signing and audit come _before_ any feature that writes to a user's cloud.
5. **Every rule, template and prompt has an eval.** No regressions in what users trust.
6. **Fresh start on the right stack.** The old prototype is frozen as reference; new code follows `ARCHITECTURE.md §2`.
7. **One engine, many surfaces.** Every feature lands in `packages/engine` first, then gets exposed in CLI, MCP, `ace ui`/desktop and web.

---

## 2. Stage Overview

| Stage | Weeks | Theme                                                                 | Proof gate                                                                         |
| ----- | ----- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **0** | 1–2   | Reset & validate                                                      | 20 interviews; 10 real repos scanned manually with findings owners call "real"     |
| **1** | 3–9   | **Launch Check: engine + CLI + MCP + `ace ui`**, open source          | Public launch; 500 weekly active scans; 20% of scanners run a fix                  |
| **2** | 10–17 | **ACE Desktop beta + Guard (GitHub Action)**                          | Desktop: 1,000 installs, 40% run a second scan within a week; 300 repos with Guard |
| **3** | 18–27 | **Ship to AWS (starter tier) + Runner basics** (CLI + desktop wizard) | 80% ship success on supported stacks; 100 apps deployed                            |
| **4** | 28–37 | **Control plane + Watch + On-Call + billing** (first ACE server)      | First 100 paying users; 0 AI-caused incidents                                      |

> **Zero-budget rule (see `STRATEGY.md §8.1`):** Stages 0–3 need **no ACE-operated server** and cost $0/month. The first server-side component (control plane) is built in Stage 4 on free tiers, when paying users can cover it.
> | **5** | 38–52 | **Teams, more stacks, PaaS adapter, standard tier** | $15–30k MRR, 15% MoM growth |
> | **6** | Year 2 | Scale: Business plan, compliance packs, GCP, agency features | Seed/Series A metrics |

---

## 3. Stage 0 — Reset & Validate (Weeks 1–2)

**Engineering hygiene: ✅ DONE (2026-12-21)**

- ✅ Repository under git. `.env` files ignored, and the prototype secrets file was moved out of the project (its keys must be rotated; see `progress.md`).
- ✅ Prototype preserved on the `archive/prototype` branch and removed from `main`.
- ✅ Monorepo scaffolded: pnpm workspaces + Turborepo, Biome, Vitest, TypeScript strict; packages `schemas`, `engine`, `cli`.
- ✅ CI matrix (Windows/macOS/Linux): lint, typecheck, tests, build, CLI smoke test.
- ⏭ Moved to Stage 1: Bun single-binary build, `packages/ui`.

**Validation: 🟡 kit ready, founder action needed**

- 🟡 Interview 20 target users: guide in `docs/research/interview-guide.md`, log in `docs/research/interviews-log.md`.
- ✅ 51 public repos with marks of AI coding tools scanned and the findings reviewed (2026-12-26): `docs/research/corpus-log.md`.
- ✅ Production Readiness Standard v0.2 (25 rules), adjusted to what the repos showed: `docs/standard/README.md`.

**Exit criteria:** a written list of the top 10 problems, with evidence of frequency. Change the plan if they differ from our assumptions.

---

## 4. Stage 1 — Launch Check (Weeks 3–9)

**Build (status as of 2026-12-21):**

- ✅ `packages/schemas`: App Model, Service, Finding, CheckReport (Zod).
- ✅ `packages/engine`: workspace loader (.gitignore + `.aceignore`, no symlinks, size caps), detectors (Next.js, Node/Express/Fastify, Vite static, FastAPI/Python; pnpm/npm/yarn workspaces and `frontend/`/`backend/`/`apps/*` layouts), env-var usage detection, rules engine, score, text/JSON/SARIF/HTML reports.
- ✅ **25 rules** in five pillars (11 until 2026-12-26).
- ✅ `packages/cli`: `ace check | fix | explain | detect | ui | mcp`; `--fail-on` for CI; `ace fix --apply | --branch | --pr` (PR via `gh`).
- ✅ `packages/ui` + **`ace ui`**: score gauge, pillar cards, findings with plain-language explanations, diff preview, one-click apply. Local only, with a one-time token and Host/Origin checks.
- ✅ `ace mcp`: tools `ace_check`, `ace_explain`, `ace_detect`, `ace_fix_preview` (no write tool by design).
- ✅ Standalone binaries via Bun for 5 platforms, built in CI (`binaries` job).
- ✅ Eval corpus: 5 fixture apps with expected findings, plus auto-fix verification; 19 tests.
- ✅ Optional AI review (`packages/ai`, `ace ai`, AI review tab): local Ollama, Claude or any OpenAI-compatible service. See `progress.md` for measured quality.
- ✅ Package check (`--online`, osv.dev), secrets in built websites, syntax-tree analysis (`@babel/parser` instead of tree-sitter: no native files to ship), README badge (`ace badge`).
- 🟡 Built, not published: npm package (`pnpm --filter @ace/cli npm-package`), MCP registry entry, docs site (`site/`, workflow `site.yml`). Publishing needs the founder's accounts and decision.

**Launch:** open-source on GitHub; post on developer communities; publish the MCP server to registries; write "production checklist for AI-built Next.js apps".

**Proof gate:** 500 weekly active scans, 20% fix activation, qualitative "this caught something real" feedback.

---

## 5. Stage 2 — ACE Desktop Beta + Guard (Weeks 10–17) — no server

> **Status (2026-12-27): features built, beta not published.** GitHub import, welcome screen with a sample app, notifications and signed auto-updates were added. Two changes from the plan: GitHub sign-in uses the GitHub CLI's login instead of an ACE OAuth app (nothing to register, and ACE never sees the token), and updates cannot be proven until a second release exists. Still open: usability tests with 5 people.

**Build — Desktop (weeks 10–13):**

- `apps/desktop`: Tauri 2 shell around `packages/ui`; engine binary as sidecar over JSON-RPC stdio.
- Projects list, drag-and-drop folders, GitHub repo picker (GitHub sign-in via OAuth device flow, token kept in the OS keychain; no ACE server involved), tray status, native notifications.
- **Unsigned beta installers** (Windows .msi/.exe, macOS .dmg, Linux AppImage/.deb) on GitHub Releases, with clear "how to open" instructions. Auto-updates signed with the free Tauri updater key. Paid OS code signing is bought before the public desktop launch (see `STRATEGY.md §8.1`).
- Onboarding flow designed for non-experts; usability-test with 5 target users before public beta.

**Build — Guard (weeks 14–17), runs entirely in the user's GitHub:**

- `packages/action`: `ace-guard` GitHub Action (PR comment, check run, SARIF upload to GitHub code scanning, score delta against the base branch).
- Score history stored **locally** (desktop/CLI) and in the repo as an optional `.ace/score.json` + README badge generated by the Action. No ACE server needed.
- Shareable reports as static HTML files that users can attach or host on GitHub Pages.
- Add Python/FastAPI detectors and rules.
- Metrics without a server: GitHub stars, npm downloads, GitHub Release download counts, Marketplace installs. Optional anonymous opt-in ping via a Cloudflare Worker (free tier).

**Proof gate:** Desktop: 1,000 installs and 40% second-scan rate within a week. Guard: 300 repos, 40% still active after 4 weeks.

---

## 6. Stage 3 — Ship to AWS (Weeks 18–27)

> **Status (2026-12-22): built and tested on real AWS.** Lambda tier (secrets, health check, automatic rollback, alerts, deploy records), static sites (S3 + CloudFront), DynamoDB database option, local approvals and audit log, 30-app deploy corpus in CI. A deploy from a separate repository works end to end. The desktop wizard ("Go live" tab) was added on 2026-12-27. **RDS Postgres is left out for now:** it runs, and costs money, all day even for an app nobody uses, which breaks the $0 rule. Apps that need Postgres use a hosted database through a secret. Remaining for the proof gate: real users. App Runner was replaced by Lambda (new AWS accounts cannot create App Runner services). See `progress.md`.

**Safety foundation first (weeks 18–20), no server:**

- `ActionRequest` model, policy engine (risk levels from `SECURITY.md`), single-use nonces, expiry.
- **Local approvals:** approved in the desktop app or CLI and signed with a per-user key held in the OS keychain. For deploys through CI, **merging the reviewed PR (with branch protection) is the approval**, and the workflow verifies the plan hash committed in that PR.
- Append-only, hash-chained audit log stored locally and as deploy records in the repo (`.ace/deploys/`) and GitHub Actions logs.
- Alerts from the Runner go through **AWS SNS email** in the user's own account.

**Then deployment (weeks 21–27), in CLI and as the desktop Ship wizard:**

- `packages/modules`: `aws-bootstrap` (OIDC role, permission boundary, state bucket, ECR), `aws-starter` (App Runner + RDS micro or external DB + S3/CloudFront), `ace-runner` (probe function only at this stage).
- Planner with tiers, AWS cost estimation, risk classification, plan hash.
- Bundler: Dockerfile templates per stack, `infra/`, `ace-deploy.yml`, `ace.yaml`.
- `ace ship` end to end, including secrets written straight to Secrets Manager from the CLI.
- Health verification + automatic rollback to the previous image.
- Eval: 30 corpus apps must deploy cleanly in a sandbox AWS account (AWS Free Tier + Activate credits; run weekly, not nightly, and destroy every stack after the run to stay at ~$0).

**Proof gate:** 80% ship success on supported stacks with no manual infra edits; 100 apps live; zero security incidents.

---

## 7. Stage 4 — Control Plane + Watch + On-Call + Monetization (Weeks 28–37)

This is the **first stage with an ACE server**, hosted on free tiers (Neon Postgres, Fly.io/Render, Cloudflare, Resend) for $0–20/month.

**Build — control plane (weeks 28–31):**

- `apps/api` (Hono + Postgres + Better Auth): GitHub sign-in, orgs, apps, score and deploy history sync (opt-in import from local/repo records).
- Cloud approvals: KMS-signed Action Requests, approvals from the phone (PWA), cloud audit log. Local approvals keep working for free users.
- `apps/web` (SPA/PWA on `packages/ui`): portfolio, approvals, incidents.

**Build — operations (weeks 32–37):**

> **Started early, local and $0 (2026-12-22):** `ace diagnose` reads the deployed app's Lambda logs with the user's own AWS login, recognises common failures (crash on start, missing package, missing setting, timeout, out of memory, database unreachable, AWS permission, unhandled errors), explains cause and fix, and links each to the deploy that caused it. No ACE server.

- Runner: `observe` (metrics/log summaries with redaction), `cost`, `executor` (rollback, restart, scale-within-bounds, toggle flag, rotate secret).
- Incident pipeline: alert ingestion, deploy correlation, heuristics, LLM structured diagnosis, actions, timeline, post-mortem draft.
- Incident Memory v1 (per-app retrieval).
- Notifications: email, Slack, Discord, web push.
- Stripe billing, entitlements, hosted-AI credits.
- Incident eval suite (seeded failures: bad env var, failed migration, OOM, dependency outage, expired cert, cost spike).

**Proof gate:** 100 paying users; diagnosis confirmed correct ≥ 70%; 0 AI-caused incidents.

---

## 8. Stage 5 — Expansion (Weeks 38–52)

- Teams: roles, member invites, policies UI, audit export.
- `aws-standard` tier (ECS Fargate + ALB, PITR, VPC endpoints), tier upgrade recommendations.
- PaaS adapter (Render or Railway) for users who refuse AWS.
- More stacks: Django, Remix/SvelteKit, background workers, Redis/queues.
- Drift detection (scheduled `tofu plan` in CI → findings).
- Agency workspaces and white-label reports.
- Public research report from anonymized, aggregated findings data.

**Proof gate:** $15–30k MRR, ≥ 15% month-over-month growth, net revenue retention ≥ 100%.

---

## 9. Year 2 — Scale

- Business plan: SSO/SAML, data residency, SLA.
- Compliance evidence packs (map readiness and infra controls to SOC 2 / ISO 27001 controls).
- GCP Cloud Run target; Azure later if customer demand is proven.
- Pre-authorized low-risk auto-remediation, governed by policy with complete audit.
- Native mobile app for approvals and incidents.
- Verified production templates marketplace.

---

## 10. Explicitly Deferred / Removed From the Old Roadmap

| Old item                                                | Decision                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------- |
| Server-side repo cloning + analysis                     | Removed. Analysis is local/CI only                                  |
| "Default" NAT-gateway VPC + Fargate + ALB for every app | Removed. Replaced by tiers; starter is default                      |
| MongoDB/DocumentDB as a deploy target in MVP            | Deferred to Stage 5+. Postgres first                                |
| Multi-cloud                                             | Year 2+, demand-driven                                              |
| Fully autonomous self-healing                           | Year 2+, only pre-authorized low-risk actions                       |
| Desktop app as the only interface                       | Replaced by one engine with four surfaces; desktop ships in Stage 2 |
| Kubernetes                                              | Not planned                                                         |

---

## 11. Team and Funding Plan (Realistic)

| Phase      | Team                                             | Funding                                                                                                                        |
| ---------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Stages 0–3 | Founder (full-stack)                             | Bootstrapped at **$0/month** (no servers); apply for AWS Activate, free open-source code signing, cloud and AI credit programs |
| Stage 4    | + 1 infra/SRE-minded engineer (co-founder ideal) | Pre-seed/angels or accelerator once Stage 1 proof gate is met                                                                  |
| Stage 5    | 4–6 people (eng, DX/content, part-time design)   | Seed on traction ($15–30k MRR)                                                                                                 |

The most valuable hire is a co-founder with real production/SRE experience. Users trust ACE with their production systems, so credibility in operations is part of the product.
