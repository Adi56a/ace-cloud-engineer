# AI CLOUD ENGINEER — STRATEGY

> Company strategy: market, competition, positioning, business model and go-to-market.
> Product definition lives in `PROJECT.md`, the technical design in `ARCHITECTURE.md`, and the build order in `ROADMAP.md`.
>
> **Research note:** the competitor and market facts here come from desk research and general industry knowledge as of late 2026. Check every pricing figure and competitor capability again before using this document for fundraising or pricing decisions. Fast-moving players change quickly.

---

## 1. The Decision in One Paragraph

AI Cloud Engineer will **not** be another "deploy from GitHub" platform. That market belongs to Vercel, Render and Railway, and AI app builders now host apps themselves. We will be **the production engineer for software built with AI**. It is a local-first agent that plugs into the AI coding tools developers already use. It **makes an AI-built app production-ready**: it finds what will break, leak or overspend, and fixes it as reviewable pull requests. It **ships the app to infrastructure the developer owns**. Then it **keeps the app healthy**: it watches it, explains incidents in plain language and proposes fixes. The first product, Launch Check, is free forever and costs us almost nothing to serve. We earn money from the part only we can do well: continuous, always-on operations.

**Tagline:** _You built it with AI. We keep it alive in production._

---

## 2. The Problem, Stated Precisely

AI coding tools (Claude Code, Cursor, Copilot, Lovable, Bolt, Replit, v0 and others) have collapsed the cost of _writing_ software. They have not collapsed the cost of _running_ it. The result is a large and growing population of apps that:

1. **Work on a laptop and fail in production.** Typical causes are missing env vars, hardcoded localhost URLs, no migrations, a dev server used as the start command, and no health endpoint.
2. **Ship with serious security holes.** Typical holes are secrets committed or bundled into the frontend, Supabase/Firebase rules left open, no auth on API routes, permissive CORS, unpinned dependencies with known CVEs, and AI/LLM API keys exposed client-side (which creates real billing abuse).
3. **Have no operations at all.** There are no logs anyone reads, no alerts, no backups and no rollback. The owner learns about outages from users.
4. **Overspend or get surprise bills.** Examples: runaway LLM API usage, the wrong instance class, NAT gateways nobody needed, or a leaked key mining crypto.
5. **Have owners who cannot debug them.** The person who "wrote" the app often cannot read a stack trace, a Terraform plan or an IAM policy.

Problems 2–5 are **not solved by any one-click host**. Vercel will host an app with a leaked service-role key without complaint. This is the gap.

---

## 3. Who We Serve (in Order)

| Priority          | Segment                                                                                                                              | Pain                                                                                                    | Willingness to pay                             | Why them                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **1 — Beachhead** | **AI-assisted builders shipping real products**: indie hackers, solo founders, freelancers and agencies building client apps with AI | "It works, but I'm scared to launch / it broke and I don't know why"                                    | Low–medium ($0–49/mo), very high volume, viral | Huge and growing, reachable through the communities and tools they already use, and nobody owns "production safety" for them |
| **2 — Expansion** | **Seed–Series A startups (2–30 engineers) with no dedicated DevOps/SRE**                                                             | Need to be in their own AWS account (credits, customer/compliance asks). The first infra hire is $150k+ | Medium–high ($99–999/mo)                       | Real budgets, AWS credits that push them into AWS, and they graduate from segment 1                                          |
| **3 — Later**     | **Agencies / dev shops managing many client apps**                                                                                   | Operating 20–200 small client apps with no SRE                                                          | High (per-app pricing)                         | Multiplies seats; strong word-of-mouth                                                                                       |
| **Not now**       | Enterprises with platform teams                                                                                                      | Already have tools and people                                                                           | —                                              | Long sales cycles, security reviews; it would kill a small team                                                              |

**Decision:** we deliberately do **not** target "people who know nothing at all". Absolute beginners are well served by the hosting built into Lovable, Replit and similar builders, and they will not pay for operations. Our user has _shipped or is about to ship something people use_, so downtime, leaks and bills now matter to them.

---

## 4. Market Reality (Brutally Honest)

### What is true

- AI coding adoption is mainstream. A large share of new code in 2026 is AI-generated or AI-assisted. The number of deployed apps whose owners lack operations skills is rising fast.
- Security incidents in AI-built apps (exposed keys, open databases) are common, public and embarrassing. That makes "is my app safe?" an emotional, urgent question, and urgent questions are easy to market to.
- The DevOps/SRE skills gap is real and persistent. Startups delay hiring infra engineers as long as they can.
- "AI SRE" / incident-response agents are a hot venture category, which proves buyers exist. That attention is aimed mostly at enterprises.

### What is hard

- **Hosting is a commodity, and it's getting cheaper.** Charging for "we deploy it" is a race to the bottom against companies with nine-figure funding. **We will not charge for deploys.**
- **Coding agents can already write Terraform.** Claude Code or Cursor plus the official AWS MCP servers can produce a working deployment for a capable developer. Our value has to be _what a generic agent does not do by itself_: an opinionated and verified production standard, continuous monitoring, incident memory, safety rails and a track record.
- **Platform risk.** Vercel, AWS (Q Developer/Kiro), the AI builders or the coding agents could add "production readiness" features. Our defenses are speed, neutrality (we work across every builder, every coding agent and the user's own cloud), and the data that accumulates from operating real apps.
- **Reliability is everything.** One AI-caused production outage or deleted database can end the company. Safety is the product, not a feature.

### Market sizing (directional, not investor-grade)

- Top-down numbers like "DevOps tools are a $10B+ market" are true and useless.
- **Bottom-up target for a meaningful business:** 400,000 builders use the free product → 4% convert at an average of $35/mo ≈ **$6.7M ARR**, before any team/startup revenue. Adding 1,500 startup teams at an average of $300/mo ≈ **$5.4M ARR**. A $10M+ ARR business is plausible if the free tool spreads. That is an ambitious but not fantastical outcome, and it is what "million-dollar potential" realistically means here.

---

## 5. Competitive Landscape

| Category                           | Examples                                                                            | What they do well                       | Where they leave a gap for us                                                                                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One-click PaaS**                 | Vercel, Netlify, Render, Railway, Fly.io, Heroku, DigitalOcean App Platform         | Effortless deploys, great DX            | Host whatever you give them, insecure or not. Limited "why is this broken" help. Not in your own cloud account. Costs climb at scale                              |
| **AI app builders with hosting**   | Lovable, Bolt, Replit, v0, Firebase Studio                                          | Idea → live app for beginners           | Locked to their platform. Weak ops/security depth. Users outgrow them and "eject" into the unknown — **our best acquisition moment**                              |
| **PaaS in your own cloud (BYOC)**  | Porter, Qovery, Flightcontrol, Northflank, Coherence, SST, AWS Amplify / App Runner | Mature deployment into customer AWS/GCP | Built for engineers. No readiness auditing of AI-written code. Little plain-language incident help                                                                |
| **AI infrastructure / IaC agents** | Pulumi (Neo/AI), Firefly, env0, Spacelift, StarOps, Massdriver                      | AI-generated IaC, drift, governance     | Aimed at platform teams, not app owners. They start from infrastructure, not from the app                                                                         |
| **AI SRE / incident agents**       | Cleric, Resolve.ai, Traversal, incident.io AI, PagerDuty AI, Datadog Bits AI        | Root-cause analysis on large systems    | Enterprise pricing and sales. Assume existing observability. Not built for a solo founder's one app                                                               |
| **Security scanners**              | Snyk, GitHub Advanced Security / Dependabot, Semgrep, Aikido, GitGuardian           | Code/dependency/secret scanning         | Find issues but don't fix the deployment, don't run the app, and don't explain in plain language. Noisy for non-experts                                           |
| **General coding agents**          | Claude Code, Cursor, Copilot agent, Devin                                           | Can do almost anything when asked well  | Wait to be asked. No standing production context, no continuous monitoring, no safety policy across sessions. **We plug into them rather than compete with them** |

### Our position

We sit at the intersection that nobody owns:

```text
                 Understands the APP (code)
                          ▲
                          │        ★ AI Cloud Engineer
  Security scanners ●     │          (app-aware, fixes + ships + operates,
                          │           for non-SRE owners, in their own cloud)
                          │
 Built for experts ───────┼──────── Built for app owners
                          │
  AI SRE / IaC agents ●   │    ● PaaS / AI builders
                          │
                          ▼
              Understands only INFRASTRUCTURE / runtime
```

### Differentiators we will build and defend

1. **App-aware production standard.** A versioned, open rule set ("the Production Readiness Standard") for AI-built stacks: Next.js, Node, Python/FastAPI, Supabase, Postgres, Stripe, LLM APIs. Every finding comes with a **fix as a pull request**, not just a warning.
2. **Agent-native distribution.** We ship as an **MCP server and CLI** that runs _inside_ Claude Code, Cursor and others. The developer's existing AI gets "production engineer" tools and context. Competitors make you come to their dashboard. We go to the developer.
3. **Infrastructure you own, with no lock-in.** We generate plain Terraform/OpenTofu plus a GitHub Actions pipeline in _the user's repo_, deployed to _the user's cloud_. Cancel us and everything keeps running. That is a strong trust argument for startups.
4. **Incident memory per app.** Every deploy, alert, root cause and fix feeds a per-app knowledge graph. Diagnoses improve over time, and switching away means losing that history. This is the compounding moat.
5. **Safety as a brand.** Policy-gated actions, human approval for anything risky, no long-lived cloud credentials, and full audit. "The AI that will never drop your database."

---

## 6. Form Factor Decision: Hybrid, Local-First

| Option                                                                                    | Verdict                           | Reason                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pure web platform** (clone repos in our cloud, run builds and AI on our servers)        | ❌ Rejected                       | High compute and LLM cost per free user makes a free tier unaffordable. Holding customers' source code and cloud credentials is a large security liability and trust barrier. It competes directly with funded PaaS |
| **Desktop app only**                                                                      | ❌ Rejected as the _only_ surface | Can't watch production while the laptop is closed, which is exactly when incidents happen. Misses AI-agent users entirely                                                                                           |
| **CLI only**                                                                              | ❌ Rejected as the _only_ surface | Scares off a large share of AI-assisted builders, who are not terminal-native. Plans, costs and approvals are much clearer visually                                                                                 |
| **Hybrid: one local engine with several surfaces + in-cloud runner + thin control plane** | ✅ **Chosen**                     | Analysis and fixing run where the code already is at **near-zero cost to us**. Always-on monitoring runs **in the customer's own cloud**. Our cloud stores only metadata and hosts approvals and notifications      |

The surfaces, all powered by the same open-source engine:

1. **ACE Desktop** (Tauri 2, Windows/macOS/Linux). The most understandable experience: drag in a project, see the score, click Fix, follow the Ship wizard, and watch health from the tray. It's aimed at the beachhead segment and is the main free product for non-terminal users. It ships in Stage 2; before that, `ace ui` shows the same interface in the browser.
2. **`ace` CLI** for developers and CI.
3. **MCP server** inside Claude Code, Cursor, Windsurf and others, as the distribution channel through AI coding agents.
4. **In-cloud Runner** (deployed into the user's AWS account). Watches health, logs, metrics and cost; executes only signed, approved actions with short-lived credentials.
5. **Web control plane** (`app.`, installable on a phone). Approvals, incident alerts, teams, billing. It never sees source code or secret values.

Order of delivery: CLI + MCP + `ace ui` (fastest to validate) → Desktop beta → web control plane features as they are needed.

---

## 7. Product Line

| Product          | What it does                                                                                                                                                              | Tier                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| **Launch Check** | Scans a repo locally and gives a Production Readiness Score: security, config, reliability and cost risks, each with a plain-language explanation and an automated fix PR | Free forever                          |
| **Ship**         | Generates Dockerfile, IaC and CI/CD into the user's repo and deploys to their AWS account (or to a supported PaaS target) with a plan-review-approve flow                 | Free (user pays their own cloud bill) |
| **Guard**        | Runs the readiness checks on every PR and deploy, blocks dangerous changes and keeps the score up                                                                         | Free for 1 app, paid above            |
| **Watch**        | Always-on monitoring, uptime, error and cost alerts in plain language, and incident timelines                                                                             | Paid (limited free tier)              |
| **On-Call**      | AI incident diagnosis, proposed remediation as PR or runbook action, one-tap approval from a phone, and incident memory                                                   | Paid — the core revenue product       |

---

## 8. Business Model

### Principle: free things must cost us almost nothing

| Cost driver                      | Who pays                                                                                | How                                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Code analysis compute            | User's machine / user's GitHub Actions minutes                                          | Local CLI and CI action                                                                                        |
| LLM inference for free users     | **User (bring your own key, or a local model)**, or their existing coding agent via MCP | Through MCP, the user's own Claude/Cursor subscription does the reasoning. We provide tools, rules and context |
| Cloud resources of deployed apps | User's own cloud account                                                                | BYOC                                                                                                           |
| Monitoring compute               | User's cloud (Runner)                                                                   | A small runner in their account                                                                                |
| Control plane                    | Us                                                                                      | Thin metadata service on free/low tiers (≈$0–50/mo until real traction)                                        |

So a free user costs us **cents per month**. This is the single most important economic decision in the company.

### Pricing (launch hypothesis — validate with real users)

| Plan         | Price                         | Includes                                                                                                            |
| ------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Free**     | $0                            | Unlimited Launch Check, Ship, Guard for 1 app, basic uptime checks for 1 app, community support, BYO LLM            |
| **Pro**      | **$29/mo**                    | Up to 5 apps, Watch + On-Call, phone approvals, included hosted AI credits (no key needed), 30-day incident history |
| **Team**     | **$99/mo + $15/app above 10** | Unlimited members, roles, audit log, Slack/Teams, policies, 1-year history, SSO-lite                                |
| **Business** | From **$499/mo**              | SSO/SAML, compliance evidence packs (SOC 2 readiness mapping), custom policies, SLA, priority support               |
| **Agency**   | $199/mo for 25 client apps    | Client workspaces, white-label reports                                                                              |

**Revenue expansion levers:** per-app growth, hosted AI usage above included credits, compliance packs, and later a marketplace for verified "production templates".

**Unit economics targets:** gross margin ≥ 80% (we don't host compute), free→paid conversion of 3–5%, net revenue retention ≥ 110% through app growth.

---

## 8.1 Zero-Budget Launch Plan

**Constraint:** the founder has no budget for servers. **Decision:** Stages 0–3 run with **no ACE-operated server at all**. Everything runs on the user's computer, the user's GitHub and the user's AWS account. Our own backend (the control plane) is built in Stage 4, when paying users exist to cover it.

### What runs where, and who pays

| Part                                                              | Runs on                                                                         | Cost to us                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------- |
| Desktop app, CLI, MCP plug-in, `ace ui`                           | User's computer                                                                 | $0                           |
| Scanning, fixing, planning, deploying                             | User's computer, offline by default                                             | $0                           |
| AI explanations                                                   | User's AI coding agent (MCP), their own API key, or a free local model (Ollama) | $0                           |
| Guard checks on PRs, deploy pipeline                              | User's GitHub Actions                                                           | $0                           |
| Deployed app + ACE Runner                                         | User's AWS account (they pay AWS)                                               | $0                           |
| Alerts before Stage 4                                             | AWS SNS email/SMS in the user's account (pennies, on their bill)                | $0                           |
| Approvals before Stage 4                                          | Locally in desktop/CLI, plus GitHub PR review and merge                         | $0                           |
| Control plane (phone approvals, teams, incident history, billing) | Our server, **from Stage 4 only**                                               | Free tiers → paid by revenue |

### Free distribution and tooling

| Need                                      | Free option                                                                                              |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Source code, issues                       | Public GitHub repository                                                                                 |
| Desktop installers and binaries           | GitHub Releases (Tauri updater reads update manifests from there)                                        |
| CLI                                       | npm (`npx ace`)                                                                                          |
| Builds for Windows/macOS/Linux            | GitHub Actions (free for public repos)                                                                   |
| Website and docs                          | GitHub Pages or Cloudflare Pages (`*.pages.dev` / `*.github.io` until a domain is bought)                |
| Waitlist / optional anonymous usage pings | Cloudflare Workers + D1 free tier (or skip and use GitHub stars, npm downloads, release download counts) |
| Community                                 | GitHub Discussions, Discord (free)                                                                       |
| Deployment testing                        | AWS Free Tier + AWS Activate credits; destroy test stacks after every run                                |
| AI during development                     | Local models via Ollama, plus the founder's existing AI subscriptions                                    |

### Code signing on zero budget

- **Beta (Stages 1–2):** ship **unsigned** desktop builds, with clear "how to open" instructions (Windows SmartScreen "More info → Run anyway"; macOS right-click → Open). Push the CLI and `ace ui` as the main path, since they need no signing.
- **Apply early for free open-source signing** (e.g. SignPath Foundation for Windows).
- **Buy signing** (Apple Developer ~$99/yr, Windows Trusted Signing ~$10/mo) once there are real users or the first revenue, before the public desktop launch.

### Budget by stage

| Stage                       | Monthly cost       | Notes                                                                                                                |
| --------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| 0–3 (≈ first 6 months)      | **$0**             | Optional domain ≈ $12/year                                                                                           |
| 4 (control plane + billing) | **$0–20**          | Neon Postgres free, Fly.io/Render free or low tier, Cloudflare free, Resend free, Stripe takes a cut only of revenue |
| 5+                          | Covered by revenue | Signing, paid tiers of hosting, hosted AI for paid plans                                                             |

### Rules that keep it at zero

1. No feature before Stage 4 may require an ACE server.
2. Hosted AI is offered only on paid plans; free users bring their own model.
3. Never store users' code or run their builds on our infrastructure.
4. Every new cloud service must have a free tier that covers the first ~5,000 users, or wait until revenue.

---

## 9. Go-to-Market

The product is the marketing. Launch Check produces a **shareable score** and finds real problems in 60 seconds.

1. **Open-source the CLI and the Production Readiness Standard** (Apache-2.0). Developers trust what they can read, and contributors expand the rules for each stack.
2. **Integration-led distribution.** Listings in MCP registries, Claude Code plugins, Cursor rules/extension, a GitHub Action in the Marketplace, and "Eject from Lovable/Bolt/Replit to production" guides. **Each integration is a channel.**
3. **The "is your AI-built app safe?" moment.** A free web scan of public repos with a badge, and periodic public research ("We scanned 10,000 AI-built apps: 31% leak keys"). Publish responsibly and never name or shame individuals. Content like this earns press and backlinks.
4. **Communities:** indie hacker, AI-builder and founder communities. Build in public and ship weekly.
5. **Startup programs:** apply to AWS Activate / partner programs. Startups receiving AWS credits are natural users for "ship to your own AWS".
6. **Bottom-up to team:** a solo user who raises money brings us into their startup.

---

## 10. Milestones That Matter (Not Vanity)

| Stage      | Proof point                                                                | Target              |
| ---------- | -------------------------------------------------------------------------- | ------------------- |
| Validation | 20 user interviews. 10 real repos scanned with findings users call "real"  | Before writing Ship |
| Launch     | Public CLI + Launch Check. 1,000 GitHub stars or 2,000 weekly active scans | Month 3             |
| Activation | 30% of scanners merge at least one fix PR                                  | Month 4             |
| Retention  | 200 apps under Guard/Watch for 30+ days                                    | Month 6             |
| Revenue    | First 100 paying Pro users ($2.9k MRR); proof people pay for operations    | Month 8             |
| Seed-ready | $15–30k MRR, growing 15%+ monthly, strong retention                        | Month 12–18         |

**Kill/pivot criteria:** if users won't merge fix PRs after scanning, readiness isn't painful enough, so pivot toward pure deployment or security. If Watch/On-Call can't reach 3% conversion by month 9, re-examine whether operations is the paid wedge.

---

## 11. Risks and Mitigations

| Risk                                 | Severity | Mitigation                                                                                                                                 |
| ------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Big platform ships the same feature  | High     | Stay neutral across all hosts and agents; build incident memory and open standard; move fast                                               |
| AI action causes a production outage | Critical | Policy engine, approvals, dry-runs, protected resources, no destructive actions without explicit typed confirmation, insurance-grade audit |
| Credential compromise                | Critical | No long-lived cloud keys; role assumption with external ID; secrets never stored in plaintext by us                                        |
| Scanner false positives annoy users  | Medium   | Severity calibration, suppressions, rules tested against a public corpus                                                                   |
| LLM cost spikes                      | Medium   | BYO key/agent for free; deterministic rules first, LLM only for explanation and diagnosis                                                  |
| Solo-founder bandwidth               | High     | Ruthless scope (see `ROADMAP.md`); one cloud, three stacks, one deploy target at first                                                     |

---

## 12. What We Explicitly Will Not Do (for Now)

- Host customer apps on our own infrastructure.
- Support every language, framework and cloud. MVP: **Next.js, Node/Express, Python/FastAPI; Postgres/Supabase; AWS + one PaaS target**.
- Kubernetes.
- Autonomous production changes without human approval.
- Enterprise sales before $1M ARR.
- Multi-cloud before AWS is excellent.
