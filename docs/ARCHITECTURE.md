# AI CLOUD ENGINEER — ARCHITECTURE

> Technical blueprint for the product defined in `PROJECT.md`. Security rules that constrain every component are in `SECURITY.md`.
>
> **This architecture is chosen from scratch.** The earlier prototype (Express + MongoDB + React in `backend/` and `frontend/`) is treated as a **reference only**. Ideas and snippets may be reused, but nothing in this document is shaped to fit it.

---

## 1. Architectural Decisions

| #     | Decision                                                                                                                                                                              | Rationale                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AD-1  | **Hybrid, local-first.** Analysis, fixing and IaC execution run on the user's machine or in their CI. Monitoring runs in the user's cloud. ACE Cloud is a thin metadata control plane | Free tier costs us almost nothing; we never hold source code or long-lived cloud keys                                                                                                                                                                                                                                                                                                                                                                                               |
| AD-2  | **One engine, four surfaces:** Desktop app, CLI, MCP server (inside AI coding agents), Web control plane                                                                              | Beginners get a visual app, developers get a terminal, AI agents get tools, teams get a dashboard. Logic is written once                                                                                                                                                                                                                                                                                                                                                            |
| AD-3  | **TypeScript end to end** (engine, CLI, UI, API, runner); Rust only for the thin desktop shell                                                                                        | One language for a small team; best MCP SDK and AWS SDK support; community can write rules; shared types prevent schema drift                                                                                                                                                                                                                                                                                                                                                       |
| AD-4  | **Engine compiled to a single self-contained binary with Bun** (`bun build --compile`)                                                                                                | Users don't need Node installed; the same binary powers the CLI and is bundled inside the desktop app as a sidecar                                                                                                                                                                                                                                                                                                                                                                  |
| AD-5  | **Desktop app = Tauri 2 + React UI**, engine as sidecar over loopback HTTP + one-time token                                                                                           | Small native shell (~10 MB vs 150 MB+ Electron). **Measured in Stage 1:** the Bun-compiled engine is ~160 MB uncompressed on Windows (it embeds the Bun runtime), so the installer is currently dominated by the sidecar. **Stage 2 decision:** ship it as is for the beta (installers compress it to ~80 MB with LZMA); revisit Node SEA or a shared runtime before the paid-signing public launch, low memory, native webview, signed auto-updates, fine-grained permission model |
| AD-6  | **One shared React UI package** used by the desktop app, `ace ui` (browser, local) and the web control plane                                                                          | Build each screen once                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| AD-7  | **Deterministic engine first, LLM second**                                                                                                                                            | Reliability, testability, cost. LLM outputs are schema-validated and never executed directly                                                                                                                                                                                                                                                                                                                                                                                        |
| AD-8  | **Generated artifacts live in the user's repo** (OpenTofu, workflows, `ace.yaml`)                                                                                                     | No lock-in; reviewable in PRs                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| AD-9  | **OpenTofu + versioned ACE modules; GitHub Actions + AWS OIDC**                                                                                                                       | Open source IaC; no stored AWS keys; CI minutes are the user's                                                                                                                                                                                                                                                                                                                                                                                                                      |
| AD-10 | **ACE Runner = Lambda + EventBridge in the user's AWS account**                                                                                                                       | Always-on monitoring for ~$0–2/month on the user's bill                                                                                                                                                                                                                                                                                                                                                                                                                             |
| AD-11 | **Signed Action Requests** for every write action                                                                                                                                     | Approvals can't be forged or replayed; AI can't execute directly                                                                                                                                                                                                                                                                                                                                                                                                                    |
| AD-12 | **Control plane: Hono on Node + PostgreSQL (Drizzle) + pg-boss queue**                                                                                                                | Relational data (orgs, roles, approvals, audit) fits Postgres; one database also serves as the job queue, so there is no Redis to run                                                                                                                                                                                                                                                                                                                                               |
| AD-13 | **Model-agnostic AI layer:** agent-hosted (MCP), BYO key, local model (Ollama), ACE-hosted (paid)                                                                                     | Free users cost us nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| AD-14 | **No ACE server until Stage 4.** Every Stage 1–3 feature must work using only the user's computer, GitHub and AWS (see §12)                                                           | The founder has no budget for servers; it also proves the local-first design                                                                                                                                                                                                                                                                                                                                                                                                        |

---

## 2. Final Tech Stack

### 2.1 Engine, CLI, MCP (open source)

| Concern                    | Choice                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language / runtime         | **TypeScript**, built and compiled with **Bun** to single binaries (Windows x64/arm64, macOS arm64/x64, Linux x64/arm64); also published to npm (`npx ace`) |
| CLI framework              | `citty` or `commander` + `@clack/prompts` for interactive prompts                                                                                           |
| Code parsing               | **tree-sitter** (WASM grammars: TS/JS/Python/YAML/Dockerfile) plus language-native parsers where exact semantics matter                                     |
| Schemas / validation       | **Zod** (single source of truth → JSON Schema export for MCP tools, API and `ace.yaml`)                                                                     |
| Dependency vulnerabilities | **OSV.dev** API (free) using lockfile parsing                                                                                                               |
| Secret detection           | Own provider-specific patterns + entropy; client-bundle inspection                                                                                          |
| Git / GitHub               | `simple-git`-style wrapper using `spawn` argument arrays; GitHub REST via **Octokit**                                                                       |
| IaC execution              | Bundled/managed **OpenTofu** binary download (checksum-verified)                                                                                            |
| Cloud SDK                  | **AWS SDK for JavaScript v3** (modular clients)                                                                                                             |
| AI clients                 | Anthropic SDK, OpenAI-compatible client, Ollama HTTP; behind one `AIProvider` interface                                                                     |
| MCP                        | **Official MCP TypeScript SDK** (stdio transport)                                                                                                           |
| Local secrets              | **OS keychain** (macOS Keychain, Windows Credential Manager, libsecret) via `@napi-rs/keyring` in the CLI; via Tauri's keyring plugin in desktop            |
| Tests                      | **Vitest**; fixture repos; golden-file snapshots for findings and generated IaC                                                                             |

### 2.2 Desktop app

| Concern           | Choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell             | **Tauri 2** (Rust, kept minimal: window, tray, updater, keychain, file dialogs, sidecar management)                                                                                                                                                                                                                                                                                                                                                                                                            |
| UI                | **React 19 + TypeScript + Vite**, **Tailwind CSS v4 + shadcn/ui (Radix)**, **TanStack Router + TanStack Query**, Lucide icons, Recharts for score trends                                                                                                                                                                                                                                                                                                                                                       |
| Engine connection | The Bun-compiled `ace` binary ships as a **Tauri sidecar**. Rust starts `ace serve --desktop`, which binds to `127.0.0.1` on a random port and prints `{port, token}` once on stdout. Rust hands these to the UI through the `engine_info` command; the UI then uses the same token-protected REST API as `ace ui` (`/api/projects`, `/report`, `/history`, `/fix/preview`, `/fix/apply`). Closing stdin stops the engine. **(Implemented in Stage 2.)** Streaming progress over WebSocket is a later addition |
| Updates           | Tauri updater with signed update manifests from GitHub Releases                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Signing           | macOS: Apple Developer ID + notarization ($99/yr). Windows: **Azure Trusted Signing** (~$10/mo). Linux: AppImage + .deb with GPG signature                                                                                                                                                                                                                                                                                                                                                                     |
| Platforms         | Windows 10+, macOS 12+, Ubuntu 22.04+                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### 2.3 `ace ui` (local browser mode)

`ace ui` starts the engine with a local HTTP server (REST today; WebSocket progress later) bound to `127.0.0.1` on a random port, protected by a one-time session token in the URL. It serves the **same React UI bundle** as the desktop app. This gives users a visual experience before the desktop app exists, and remains a fallback for Linux servers and WSL.

### 2.4 Control plane (proprietary)

| Concern       | Choice                                                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| API           | **Hono** on Node 22 (TypeScript), REST + typed client generated from Zod/OpenAPI                                                   |
| Database      | **PostgreSQL** (Neon free tier at start) with **Drizzle ORM** and migrations                                                       |
| Jobs          | **pg-boss** (Postgres-backed queue) for diagnosis, notifications, webhooks                                                         |
| Auth          | **Better Auth**: GitHub OAuth (primary), email magic link, orgs/roles; SAML later                                                  |
| Device login  | OAuth device-code flow for CLI and desktop (`ace login`)                                                                           |
| Signing       | **AWS KMS** asymmetric key (Ed25519/ECDSA) for Action Requests                                                                     |
| Web app       | Shared React UI package as an SPA (Vite) served via Cloudflare; installable PWA for mobile approvals and push                      |
| Notifications | Resend (email), Slack/Discord webhooks, Web Push                                                                                   |
| Billing       | **Stripe** (subscriptions + metered hosted-AI credits)                                                                             |
| Hosting       | API on **Fly.io** (or Railway) small instance; Cloudflare for DNS/CDN/static; Neon Postgres. Target ≤ $50/month until ~5,000 users |
| Observability | OpenTelemetry → Grafana Cloud free tier; Sentry for errors                                                                         |

### 2.5 User-cloud components (open source)

| Component   | Choice                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------ |
| IaC modules | **OpenTofu** modules: `aws-bootstrap`, `aws-starter`, `aws-standard`, `ace-runner`                     |
| CI          | **GitHub Action** (TypeScript, runs the same engine binary)                                            |
| Runner      | **AWS Lambda (Node 22, TypeScript)** + EventBridge schedules + CloudWatch alarms; ARM64 for lower cost |

### 2.6 Repository and tooling

| Concern     | Choice                                                                                  |
| ----------- | --------------------------------------------------------------------------------------- |
| Monorepo    | **pnpm workspaces + Turborepo**                                                         |
| Lint/format | **Biome**                                                                               |
| E2E tests   | **Playwright** (web + `ace ui`), WebdriverIO/tauri-driver for desktop smoke tests       |
| Releases    | Changesets; GitHub Releases for binaries/desktop; npm provenance; Sigstore attestations |
| CI          | GitHub Actions matrix (win/mac/linux)                                                   |

---

## 3. System Overview

```text
┌─────────────────────────────── USER'S COMPUTER ────────────────────────────────┐
│                                                                                │
│  ACE Desktop (Tauri)        Browser (ace ui)       Claude Code / Cursor        │
│  React UI ─ JSON-RPC ─┐     React UI ─ WS ─┐       MCP client ─ stdio ─┐       │
│                       ▼                    ▼                           ▼       │
│  ┌──────────────────────────── ace engine (single binary) ──────────────────┐  │
│  │ Detectors → App Model → Rules → Fixers → Planner → Bundler → Executor    │  │
│  │ AI Adapter (agent / BYOK / local / ACE)      OS keychain     OpenTofu    │  │
│  └───────────────┬───────────────────────────────────────────┬──────────────┘  │
│                  │ metadata only                             │ PRs             │
└──────────────────┼───────────────────────────────── GitHub repo ───────────────┘
                   ▼                                          │ push / PR
┌────────── ACE CLOUD (Hono + Postgres) ─────┐   ┌── GitHub Actions (user) ──┐
│ Auth · Orgs · Apps · Scores · Approvals    │◄──┤ ace guard / plan / deploy │
│ KMS action signing · Audit · Incidents     │   │ OIDC → AWS role           │
│ Notifications · Billing · Web/PWA UI       │   └────────────┬──────────────┘
└──────────────▲─────────────────────────────┘                ▼
               │ heartbeats, alerts, summaries   ┌──────── USER'S AWS ACCOUNT ───────┐
               └─────────────────────────────────┤ App: Lambda/ECS    , RDS, S3+CF   │
                                                 │ Secrets Manager                   │
                                                 │ ACE Runner: EventBridge + Lambda  │
                                                 └───────────────────────────────────┘
```

**Crosses into ACE Cloud:** app metadata, findings (rule, severity, file path, line — no code unless the user opts in), plans and diffs, health/metric summaries, redacted incident excerpts, approvals, audit events.
**Never crosses:** source code, secret values, cloud credentials, bulk raw logs.

---

## 4. The Engine

| Module               | Responsibility                                                                                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Workspace loader** | Reads the repo locally; respects `.gitignore`/`.aceignore`; caps file sizes; never follows symlinks outside the root                                                                                     |
| **Detectors**        | Services, frameworks, package manager, monorepo workspaces, build/start commands, ports, env var usage (`process.env`, `os.environ`, `import.meta.env`, framework conventions), data stores, Dockerfiles |
| **App Model**        | Canonical Zod schema; `ace.yaml` is its editable form. Each field records source (`detected` / `ai` / `user`) and confidence                                                                             |
| **Rules Engine**     | Production Readiness Standard. Rule = `id, pillar, severity, appliesTo, check(ctx), fix?(ctx)`. AST-based; regex only as last resort                                                                     |
| **Fixers**           | Deterministic patches → branch → PR. AI-assisted fixes are labelled and always go through PR                                                                                                             |
| **Planner**          | App Model + target + tier → plan using versioned modules; cost estimate (cached AWS pricing); risk level; plan hash                                                                                      |
| **Bundler**          | Writes `infra/`, `.github/workflows/ace-*.yml`, `Dockerfile`, `ace.yaml`                                                                                                                                 |
| **Executor**         | Runs OpenTofu locally for a signed plan hash only                                                                                                                                                        |
| **AI Adapter**       | `explain`, `fillGaps`, `diagnose`, `proposeFix`. Outputs validated by Zod; invalid output rejected                                                                                                       |
| **RPC layer**        | One method registry exposed three ways: CLI commands, MCP tools, JSON-RPC (desktop / `ace ui`). Write methods return **Action Requests** that need human approval                                        |

### Engine API (shared by all surfaces)

```text
workspace.open(path)        check.run(opts) → stream<progress|finding>   check.report(format)
fix.preview(findingId)      fix.apply(ids) → ActionRequest               model.get / model.update
plan.create(target, tier)   plan.approve(id)  (human-only channel)       ship.run(planId) → stream
auth.login()  (device flow) secrets.set(key) → cloud secret store         incidents.list / get
```

---

## 5. Desktop App Design

### Main screens

1. **Home / Projects:** drag a folder or pick a GitHub repo; list of projects with readiness score and live status.
2. **Launch Check:** big score gauge, five pillar cards, findings with plain-language explanations, "Fix" / "Fix all critical" buttons, diff preview before applying.
3. **Ship wizard:** step-by-step (connect GitHub → connect AWS → review detected app → enter secrets → review plan with cost → approve → live progress → live URL).
4. **Production:** health, recent deploys, alerts, incidents with AI explanation and action buttons (Rollback / Open fix PR).
5. **Settings:** AI provider (use my Claude/Cursor, API key, local Ollama, ACE hosted), accounts, notifications, updates.

### Behaviour

- System tray icon with health status per app; native notifications for alerts.
- Works fully offline for Launch Check; signs in only for cloud features.
- Approval of risky actions happens **in the UI**, never through the engine's MCP channel.
- The engine sidecar runs with the user's permissions; Tauri capabilities restrict the UI to the sidecar commands, dialog, keychain, notification and updater plugins only.

---

## 6. AI Layer

- **Used for:** explaining findings, filling App Model gaps, non-template fixes (via PR), incident diagnosis, post-mortems.
- **Not used for:** deciding to execute, generating IaC from scratch (it only picks and parameterizes versioned modules), writing IAM policies.
- **Diagnosis pipeline:** alert → bundle (recent deploys/diffs, metric anomalies, redacted logs, config changes, similar past incidents) → deterministic heuristics → LLM structured diagnosis (`cause, evidence[], confidence, actions[]` from the allow-list) → validation → UI.
- **Incident Memory:** per-app incidents, causes, fixes, with embeddings stored in Postgres (`pgvector`). Private per org; no cross-customer training without opt-in.
- **Evals:** corpus of broken apps and seeded incidents run in CI for every rule/prompt/model change.
- **Hosted models (paid):** a fast Claude model for explanations, the most capable Claude model for diagnosis; swappable through the adapter.

---

## 7. Key Schemas (abridged)

```yaml
# ace.yaml — committed to the user's repo
version: 1
app: acme-store
services:
  web:
    path: apps/web
    stack: nextjs
    build: pnpm build
    start: pnpm start
    port: 3000
    env: [NEXT_PUBLIC_API_URL, DATABASE_URL(secret), STRIPE_SECRET_KEY(secret)]
    health: /api/health
data:
  db: { engine: postgres, provider: rds, size: small }
target: { cloud: aws, region: us-east-1, tier: starter }
policy:
  auto_apply_max_risk: low
  protected: [data.db]
```

```text
Finding       { ruleId, pillar, severity, service, file, line, message, fixAvailable, status }
Plan          { id, appId, env, planHash, resources[], costDelta, riskLevel, createdBy }
ActionRequest { id, orgId, appId, env, type, params, planHash?, riskLevel,
                requestedBy(user|agent|runner), approvals[], expiresAt, nonce, signature }
Incident      { id, appId, startedAt, signals[], suspectedDeploy?, diagnosis, actions[], resolvedAt }
```

---

## 8. Infrastructure Tiers (Cost-Sane Defaults)

| Tier                  | For                  | Services                                                                                                                                                    | Est. AWS cost                        |
| --------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **starter** (default) | MVPs, early startups | AWS Lambda (container + Web Adapter + function URL; App Runner is closed to new AWS accounts); keep existing Supabase/Neon; SSM for secrets; no NAT gateway | $0 idle, free tier covers small apps |
| **standard**          | Paying customers     | ECS Fargate + ALB, RDS with PITR, private subnets + VPC endpoints, basic WAF                                                                                | ~$60–150/mo                          |
| **resilient**         | Revenue-critical     | Multi-AZ RDS, ≥2 tasks across AZs, autoscaling, NAT per AZ                                                                                                  | $200+/mo                             |

---

## 9. Deployment Flow

```text
1. detect → App Model (user confirms uncertain fields)
2. readiness gate: critical findings block unless risk is accepted (recorded)
3. secrets → written from the user's machine directly to AWS Secrets Manager
4. one-time bootstrap with the user's local AWS session (or CloudFormation quick-create link):
     OIDC deployer role + permission boundary, ECR, state bucket, ace-runner
5. plan → resources, cost, risk → human approval → signed ActionRequest
6. PR with infra/ + workflows + ace.yaml → user merges
7. GitHub Actions: build → push → tofu apply (verifies signed plan hash) → deploy → health check
8. success: live URL, app registered with Runner │ failure: auto-rollback + incident with diagnosis
```

---

## 10. Repository Layout

```text
/  (pnpm + Turborepo)
├── packages/
│   ├── engine/      core logic: detectors, rules runner, fixers, planner, AI adapter, RPC   (OSS)
│   ├── rules/       Production Readiness Standard rules + fixtures                         (OSS)
│   ├── schemas/     Zod schemas → JSON Schema                                              (OSS)
│   ├── cli/         CLI + MCP server + `ace serve` / `ace ui`                              (OSS)
│   ├── ui/          shared React components and screens                                    (OSS)
│   ├── modules/     OpenTofu modules                                                       (OSS)
│   ├── runner/      Lambda functions                                                       (OSS)
│   └── action/      GitHub Action                                                          (OSS)
├── apps/
│   ├── desktop/     Tauri 2 shell (src-tauri/) + UI entry                                  (OSS)
│   ├── api/         control plane (Hono, Drizzle, pg-boss)                                 (proprietary)
│   └── web/         control plane SPA/PWA using packages/ui                                (proprietary)
├── evals/           broken-app corpus + incident scenarios
└── docs/            STRATEGY, PROJECT, ARCHITECTURE, ROADMAP, SECURITY, progress
```

**Open-core boundary:** everything users run on their machine or in their cloud is open source (trust + distribution). The control plane, approvals service, incident intelligence and hosted AI are proprietary.

---

## 11. What Happens to the Existing Prototype

**Done in Stage 0:** the `backend/` and `frontend/` prototype was removed from `main` and preserved on the git branch `archive/prototype` (reference only, never deployed).

- The detection ideas in `staticScanner.js` and the AI provider abstractions inform `packages/engine`.
- Visual ideas from the React views can inform `packages/ui`.
- Server-side cloning (`gitService.js`), the key-file secret store and the always-NAT infra planner are **not carried forward**.

---

## 12. Cost of Running ACE (Our Side)

**Zero-budget mode (Stages 0–3): no ACE server exists.** Full plan in `STRATEGY.md §8.1`.

| Item                                                                 | Stages 0–3                                     | Stage 4+                                                         |
| -------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------- |
| Control plane API (Fly.io/Render)                                    | **Not built**                                  | $0–10/mo                                                         |
| Postgres (Neon)                                                      | **Not built**                                  | Free tier → $0–20/mo                                             |
| Distribution (GitHub Releases, npm, GitHub Actions for public repos) | $0                                             | $0                                                               |
| Website/docs (GitHub Pages / Cloudflare Pages)                       | $0                                             | $0                                                               |
| Optional waitlist / anonymous pings (Cloudflare Workers + D1)        | $0 (free tier)                                 | $0                                                               |
| Cloudflare, Resend, Grafana Cloud, Sentry                            | —                                              | Free tiers                                                       |
| Code signing                                                         | $0 (unsigned beta; apply for free OSS signing) | ~$99/yr Apple + ~$10/mo Windows, once there are users or revenue |
| Domain                                                               | Optional (~$12/yr)                             | ~$12/yr                                                          |
| Hosted AI                                                            | Not offered (users bring their own model)      | Paid plans only, metered                                         |

**Total: $0/month for Stages 0–3; $0–20/month in Stage 4 until revenue covers it.**

### How server-dependent features work before Stage 4

| Feature               | Serverless implementation (Stages 1–3)                                                                               | Stage 4 upgrade                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Sign in to GitHub     | OAuth device flow from desktop/CLI; token in OS keychain                                                             | Same, plus ACE account              |
| Score history, badges | Local store + `.ace/score.json` and badge generated by the GitHub Action                                             | Synced to the control plane         |
| Approvals             | Desktop/CLI prompt signed with a local keychain key; for CI deploys, a reviewed and merged PR carrying the plan hash | KMS-signed approvals from phone/web |
| Audit log             | Local hash-chained log + `.ace/deploys/` records + GitHub Actions logs                                               | Cloud audit log per org             |
| Alerts                | Runner → AWS SNS email/SMS in the user's account                                                                     | Slack/Discord/push + AI diagnosis   |
| Incident diagnosis    | On demand in desktop/CLI with the user's own AI                                                                      | Automatic, with Incident Memory     |

---

## 13. Observability of ACE Itself

OpenTelemetry across API and jobs; Sentry in API, web and desktop (opt-in, scrubbed); public status page. CLI/desktop telemetry is **opt-in and anonymous** (command, duration, success — never code or paths).
