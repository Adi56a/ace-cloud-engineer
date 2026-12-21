# AI CLOUD ENGINEER — PRODUCT

> What we are building and why. Strategy and market: `STRATEGY.md`. Technical design: `ARCHITECTURE.md`. Build order: `ROADMAP.md`. Security rules: `SECURITY.md`. Current status: `progress.md`.

---

## 1. One-Line Definition

**AI Cloud Engineer (ACE) is the production engineer for apps built with AI.** It makes an app production-ready, ships it to infrastructure the owner controls, and keeps it running.

### How users use it: one engine, four surfaces

| Surface                                 | For whom                                      | What it feels like                                                                                                  |
| --------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **ACE Desktop** (Windows, macOS, Linux) | Founders and builders who prefer a visual app | Drag in a project folder → see a score → click "Fix" → click through a "Ship" wizard → watch your app from the tray |
| **`ace` CLI**                           | Developers comfortable in a terminal; CI      | `npx ace check`, `ace ship`                                                                                         |
| **Inside AI coding agents** (MCP)       | Claude Code / Cursor / Windsurf users         | "Make this production-ready and deploy it"                                                                          |
| **Web + phone** (control plane)         | Everyone with a deployed app; teams           | Approve actions, get incident alerts, team management                                                               |

All four run the same engine, so results are identical everywhere. Before the desktop app ships, `ace ui` opens the same visual interface in the browser.

_You built it with AI. We keep it alive in production._

---

## 2. Product Principles

1. **Meet users where they already are.** Visual users get the desktop app, developers get the CLI, and AI-agent users get MCP tools. The web app is for oversight, approvals and teams. Understandability matters more than features: every screen must make sense to someone who has never used AWS.
2. **Fix, don't just flag.** Every finding comes with a plain-language explanation and, where possible, a ready-made fix as a pull request.
3. **The user owns everything.** Generated Dockerfiles, IaC and pipelines live in the user's repo. Resources live in the user's cloud account. Leaving ACE breaks nothing.
4. **Deterministic first, AI second.** Rules, templates and validated plans do the work. The LLM explains, diagnoses and handles the long tail. No LLM output is executed without validation and policy checks.
5. **Safety is the product.** Every action that changes anything is previewed, policy-checked, approved where risky, audited and reversible where possible.
6. **Free must cost us almost nothing.** Computation runs on the user's machine, CI or cloud, with their own model or key.
7. **Narrow and excellent beats broad and flaky.** A few stacks, done perfectly, before expanding.

---

## 3. Target User

**Primary:** a builder who has shipped or is about to ship a real app built largely with AI tools, and who is not an infrastructure expert. Examples: indie hackers, solo founders, freelancers, agencies, and developers who just "ejected" from Lovable/Bolt/Replit.

**Secondary:** seed–Series A startups without a DevOps/SRE hire who need their app in their own AWS account.

**Their core questions:**

- "Is my app safe to launch?"
- "Why does it work locally but break in production?"
- "How do I get this onto real infrastructure without learning AWS?"
- "It's down. What happened, and what do I do?"
- "Why is my bill so high?"

---

## 4. Supported Scope for MVP

| Dimension      | Supported at launch                                                                                                                                                                             | Later                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Stacks         | **Next.js (App Router), Node.js/Express/Fastify, Python/FastAPI**; Vite/React static frontends                                                                                                  | Django, Rails, Go, Remix/SvelteKit/Nuxt, workers/queues |
| Data           | **Postgres (incl. Supabase, Neon, RDS)**, Redis                                                                                                                                                 | MongoDB, MySQL                                          |
| Repo shapes    | Single app **and monorepos** (pnpm/npm/turbo workspaces, `frontend/` + `backend/` layouts)                                                                                                      | Polyglot monorepos                                      |
| Deploy targets | **AWS in the user's account**: App Runner or ECS Fargate for services, S3+CloudFront for static sites, RDS Postgres. Plus **one PaaS adapter (Render or Railway)** for users who don't want AWS | Fly.io, GCP Cloud Run, Azure Container Apps             |
| IaC            | **OpenTofu/Terraform** modules written into the repo                                                                                                                                            | Pulumi output                                           |
| CI/CD          | **GitHub Actions** with OIDC to AWS (no stored keys)                                                                                                                                            | GitLab CI                                               |
| Agents         | **MCP server** (Claude Code, Cursor, Windsurf, VS Code, Claude Desktop) + standalone CLI                                                                                                        | Native IDE extensions                                   |

Cost-sane defaults are mandatory. A hobby/production app must not be given a NAT-gateway VPC and a multi-AZ database by default. Every plan shows a monthly cost estimate, and the default tier for a new app should target **under $25/month** on AWS.

---

## 5. The Product, Module by Module

### 5.1 Launch Check (Free forever)

`ace check` scans a repository locally and gives a **Production Readiness Score (0–100)** across five pillars:

| Pillar            | Example checks                                                                                                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Security**      | Committed or client-bundled secrets; LLM/Stripe/service-role keys in the frontend; open Supabase RLS / Firebase rules; unauthenticated API routes; wildcard CORS; missing rate limiting on expensive endpoints; vulnerable dependencies |
| **Configuration** | Env vars used in code but undocumented; hardcoded `localhost` URLs; dev server used as the start command; missing `.env.example`; build-time vs runtime env confusion (`NEXT_PUBLIC_*`)                                                 |
| **Reliability**   | No health endpoint; no DB migrations strategy; no graceful shutdown; missing error boundary; unpinned runtime versions; no backups configured                                                                                           |
| **Observability** | No structured logging; errors swallowed; no error tracking hook                                                                                                                                                                         |
| **Cost**          | Unbounded LLM calls; no usage caps; oversized infra choices; missing caching for static assets                                                                                                                                          |

Each finding has a severity, a plain-language "why this matters", evidence (file and line), and one of: **Auto-fix PR**, **guided fix**, or **accept risk** (recorded).

Output formats: terminal, JSON, SARIF (for GitHub code scanning), a shareable HTML report, and a README badge.

### 5.2 Ship (Free; user pays their own cloud)

`ace ship` turns a ready app into a running one:

1. Builds a verified **App Model** (services, build/start commands, ports, env vars, data stores) from deterministic detection. The LLM is used only to fill gaps, and it marks its confidence.
2. Asks the user only for what it cannot infer, such as secret values (sent straight to the cloud secret store) or a domain.
3. Generates a **Deployment Bundle** into the repo: `Dockerfile` (if needed), `infra/` IaC modules, `.github/workflows/deploy.yml`, and `ace.yaml` (the app's production manifest).
4. Shows a **Plan**: resources, monthly cost estimate, risk level and diff. The user approves.
5. Provisions with OpenTofu in the **user's CI or local machine**, using short-lived credentials. Then it deploys, runs health checks and returns a live URL.
6. Every later push follows the same pipeline: build → readiness gate → plan → (auto or approval) → deploy → verify → automatic rollback on failure.

### 5.3 Guard (Free for 1 app)

Runs Launch Check and plan risk analysis on every pull request as a GitHub Action / App. It comments with score changes, blocks merges that introduce critical issues (configurable), and flags risky infra diffs (destroying a database, opening a security group to the world).

### 5.4 Watch (Paid; basic free tier)

The **ACE Runner** is deployed into the user's cloud. It does uptime and synthetic checks, error-rate and latency tracking, log pattern detection, cost anomaly detection, certificate and domain expiry, and backup verification. Alerts are written in plain language and sent by email, Slack, Discord or push.

### 5.5 On-Call (Paid — the core product)

When something goes wrong, ACE:

1. **Correlates** the alert with the latest deploys, config changes, logs, metrics and the app's incident history.
2. **Explains** in plain language: what broke, the probable cause with evidence, who is affected, and how sure it is.
3. **Proposes remediation** from a fixed menu of safe actions (rollback, restart, scale, toggle feature flag, rotate key) or as a **code fix PR**.
4. **Executes only with approval**, one tap from the web or phone. Low-risk actions can be pre-authorized by policy.
5. **Remembers.** The incident, cause and fix are saved to the app's **Incident Memory** to speed up future diagnosis.

### 5.6 Agent Integration (MCP)

`ace mcp` exposes ACE as tools for any MCP-capable agent, for example: `ace_check`, `ace_explain_finding`, `ace_fix`, `ace_plan`, `ace_deploy_status`, `ace_logs`, `ace_incident_summary`. A developer can say _"make this production-ready and deploy it"_ in Claude Code. The agent uses ACE's rules, templates and safety rails instead of improvising infrastructure. Every write action still goes through ACE's policy and approval gate; the agent cannot bypass it.

### 5.7 ACE Desktop

A native app (Tauri) with the engine built in; no Node.js or terminal needed.

- **Projects:** drag a folder or pick a GitHub repo.
- **Launch Check screen:** score gauge, pillar cards, findings explained in plain language, diff preview, one-click fixes.
- **Ship wizard:** guided steps with cost shown before anything is created.
- **Production view:** health, deploys, incidents with AI explanation and action buttons.
- **Tray icon + native notifications** for app health.
- Launch Check works offline and without an account.

### 5.8 Control Plane (web, mobile-friendly)

- Portfolio of apps with readiness scores, deploy status, health, cost.
- **Approval Center**: pending actions with plan diff, risk level, cost delta; approve or reject from anywhere.
- Incident timelines and post-mortems.
- Teams, roles, audit log, policies, notifications, billing.
- It stores **metadata only**: never source code, never secret values.

---

## 6. Core User Journeys

**A0. Desktop version of "Is my app safe?"**

```text
Install ACE Desktop → drag project folder in → Score 54/100 → click "Fix all critical" → review diff → PR opened → 86/100
```

**A. "Is my app safe?" (2 minutes, no signup)**

```text
npx ace check  →  Score 54/100, 3 critical (exposed OpenAI key in client bundle, open RLS on "profiles", no auth on /api/admin)
               →  ace fix --critical  →  PR opened with fixes  →  re-check: 86/100  →  share badge
```

**B. "Put it on real infrastructure."**

```text
ace ship  →  App Model confirmed  →  asks for DATABASE_URL + domain
          →  Plan: App Runner + RDS Postgres (t4g.micro) + S3/CloudFront, est. $21/mo
          →  approve  →  PR with infra/ + workflow  →  merge  →  CI deploys via OIDC  →  live URL + health verified
```

**C. "It's down at 2 a.m."**

```text
Alert: 5xx spike on /checkout  →  push notification
ACE: "Deploy #57 (14 min ago) renamed STRIPE_WEBHOOK_SECRET; prod env still uses the old name. 100% of webhooks failing."
Options: [Rollback to #56] [Open fix PR]  →  user taps Rollback  →  verified healthy in 90s  →  incident saved
```

---

## 7. What Makes ACE Different

1. **App-aware.** It starts from the code and understands why it will fail in production, not just which cloud resources to create.
2. **Fixes, ships and operates in one loop.** Scanners only find problems, PaaS products only host, and AI SRE tools only diagnose. ACE connects all three.
3. **Agent-native.** It strengthens the AI coding agent the developer already pays for, instead of competing with it.
4. **No lock-in, own your cloud.** Plain IaC and pipelines in your repo.
5. **Incident Memory.** Gets smarter about _your_ app over time.
6. **Safety by design.** Policies, approvals, no long-lived keys, complete audit.

---

## 8. Non-Goals

- Hosting customer workloads on ACE infrastructure.
- Kubernetes, service meshes, multi-region active-active.
- Fully autonomous production changes without human approval.
- Being a general observability platform (we integrate with Sentry, Datadog and Grafana instead of replacing them).
- Supporting every language and cloud before the core stacks are excellent.

---

## 9. Success Metrics

| Metric                   | Definition                                                                      | Target (month 6)         |
| ------------------------ | ------------------------------------------------------------------------------- | ------------------------ |
| Weekly active scans      | Unique repos scanned per week                                                   | 2,000+                   |
| Fix activation           | % of scanned repos that merge ≥1 ACE fix                                        | 30%                      |
| Ship success rate        | % of `ace ship` attempts reaching a healthy live URL with no manual infra edits | 80% for supported stacks |
| Mean time to explanation | Alert → plain-language diagnosis                                                | < 2 minutes              |
| Diagnosis accuracy       | User-confirmed correct root cause                                               | ≥ 70%                    |
| Safety                   | AI-caused production incidents                                                  | **0**                    |
| Free → paid              | Conversion within 90 days                                                       | 3–5%                     |
