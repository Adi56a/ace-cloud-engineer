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
packages/ai                optional AI review: providers, secret redaction, checks on AI answers
packages/cli               `ace` CLI: check, fix, explain, detect, ui, serve, mcp; local project store
packages/ui                React + Tailwind interface shared by `ace ui` and the desktop app
packages/safety            Stage 3 safety layer: action requests, risk policy, signed approvals, nonces, audit log
packages/ship              Stage 3 Ship: AWS deployment planner, cost table, bundler
packages/modules           OpenTofu modules: aws-bootstrap, aws-starter
packages/action            ACE Guard GitHub Action (bundled to dist/index.js, committed)
apps/desktop               ACE Desktop: Tauri 2 shell (Rust), sidecar build script, icons
.github/workflows/desktop.yml  installers for Windows, macOS (arm64 + x64), Linux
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
| 30+ repo corpus reviewed; rules adjusted                                                           | ✅ 51 apps, 2026-12-26                             |
| Rotate the prototype's secrets                                                                     | 🔴 **Founder action, urgent**                      |

**Stage 0 exit criteria:** engineering ✅. Validation needs the interviews and the corpus review. Stage 1 engineering can begin in parallel, but the rule priorities should follow the corpus results.

## Urgent: Secrets to Rotate

The old `backend/.env` held a **GitHub App private key, GitHub client secret, JWT secret and MongoDB URI**. They were never committed, but the private key's contents were displayed in a terminal session during cleanup. Treat them as exposed:

1. GitHub → Settings → Developer settings → GitHub Apps → your app → **revoke the private key** and generate a new one if you still need the app (the new architecture uses device-flow sign-in instead).
2. Regenerate the GitHub client secret.
3. Change the MongoDB user password.
4. Then delete `../_ace-prototype-secrets/`.

## Where We Stand (2026-12-27)

The planned features of Stages 1, 2 and 3 are built. **No stage has passed its proof gate**, because those count real users and there are none yet.

| Next                                                                                                               | Who                                 |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| Rotate the prototype's secrets (urgent, see above)                                                                 | Founder                             |
| Try the draft beta `v0.2.0` (built 2026-12-27, all installers and signed update files present), then press Publish | Founder                             |
| Turn on the docs site: Settings → Pages → GitHub Actions, then run the workflow "Docs site"                        | Founder decides                     |
| Publish to npm: `pnpm build`, `pnpm --filter @ace/cli npm-package`, then `npm publish` in `packages/cli/npm`       | Founder (npm account)               |
| Watch 5 people use the app; 20 interviews                                                                          | Founder                             |
| Stage 4 (server, billing, on-call)                                                                                 | Only after people use Stages 1 to 3 |

**Update signing key:** `../_ace-updater-key/ace.key`, outside the repository, also stored as a GitHub secret. Back it up. If it is lost, installed apps can no longer be updated.

## Stage 1 — Launch Check: Status

**Built. Not published.**

| Item                                                                                                                                                                                                     | Status                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Engine: workspace loader (.gitignore, `.aceignore`, no symlinks, size caps)                                                                                                                              | ✅                                         |
| Detection: Next.js, Node (Express/Fastify/Koa/Hono/Nest), Vite static, FastAPI/Python; monorepos (pnpm/npm/yarn workspaces, `apps/*`, `frontend/`+`backend/`); env vars, ports, health routes, databases | ✅                                         |
| 25 rules in five pillars (see `standard/README.md`)                                                                                                                                                      | ✅ 2026-12-26                              |
| Score + per-pillar scores (formula in `standard/README.md`)                                                                                                                                              | ✅                                         |
| Reports: terminal, JSON, SARIF 2.1.0, self-contained HTML                                                                                                                                                | ✅                                         |
| `ace fix`: diff preview, `--apply`, `--branch`, `--pr` (needs `gh`); refuses stale files and unsafe paths                                                                                                | ✅                                         |
| `ace ui`: local visual interface; verified in a browser (scan → preview → apply → rescan)                                                                                                                | ✅                                         |
| `ace mcp`: 4 read-only tools; verified over stdio                                                                                                                                                        | ✅                                         |
| Standalone binaries (Bun) in CI; Windows binary tested locally, including `ace ui`                                                                                                                       | ✅ (~160 MB, see note)                     |
| Tests: 19 passing (5 eval fixtures + auto-fix verification, scoring, fixer safety, schemas)                                                                                                              | ✅                                         |
| README badge: `ace badge`, action input `badge-file`                                                                                                                                                     | ✅ 2026-12-27                              |
| Package check (`--online`), secrets in built websites, syntax-tree analysis                                                                                                                              | ✅ 2026-12-26                              |
| Optional AI review via own key / Ollama                                                                                                                                                                  | ✅                                         |
| npm package (tested by installing it outside the repo), MCP registry entry, docs site                                                                                                                    | 🟡 built, not published (founder accounts) |
| Proof gate: 500 weekly scans, 20% fix activation                                                                                                                                                         | ⏳ After launch                            |

**Known limitations**

- JavaScript and TypeScript use syntax trees for the deeper rules; Python and simple rules still use text patterns. Expect some wrong or missed findings. Use `.aceignore` to skip paths.
- The Bun binary embeds the runtime (~160 MB on Windows). Acceptable for CLI downloads; it must shrink before the desktop app ships.
- `ace fix --pr` needs the GitHub CLI (`gh`) and a configured `origin` remote.

## Optional AI Review (added 2026-12-26)

The rules find known patterns. The AI review looks for problems that need an understanding of the code, such as "any user can open another user's note". It is off by default, only reads and suggests, and never changes the score.

**Use it:** app → Settings → AI review, then the "AI review" tab of a project. Or `ace ai setup`, `ace ai review`, `ace ai off`. AI coding agents get the same instructions through the MCP tool `ace_review_brief`; ACE calls no AI in that case.

| AI                        | Cost                           | Where the code goes   |
| ------------------------- | ------------------------------ | --------------------- |
| Ollama                    | $0                             | stays on the computer |
| Claude                    | per use, shown before each run | Anthropic             |
| OpenAI-compatible service | set by that service            | that service          |

**Safety**

- Online AI: the files, destination and cost are shown first. Only exactly what was shown is sent (fingerprint check).
- `.env*` and key files are never sent. Secret values in code are replaced by `[REDACTED]`. This uses patterns, so an unusual secret could be missed.
- An answer is kept only if the code it quotes exists in a file that was sent. This stops invented code, not wrong opinions.
- The API key is encrypted with the Windows login (DPAPI) and deleted when the destination changes. On macOS/Linux use `ANTHROPIC_API_KEY` or `ACE_AI_KEY`.
- Every review is written to the audit log.

**Measured quality** (`evals/ai`, one small app with 4 planted problems, workflow `ai-eval.yml` on GitHub's free machines, 2026-12-26)

| Model                      | Found    | Other findings | Time    | Note                                   |
| -------------------------- | -------- | -------------- | ------- | -------------------------------------- |
| qwen2.5-coder:3b           | 1-2 of 4 | 1-3            | 1-2 min | suggested free model; repeats itself   |
| gemma3:4b                  | 2 of 4   | 4              | 7 min   | 1 run, before the multi-line quote fix |
| qwen3:8b                   | 1 of 4   | 0              | 14 min  | 1 run, before the multi-line quote fix |
| qwen3:4b, qwen2.5-coder:7b | -        | -              | -       | stopped, not finished after 30 min     |

Free local models are hints at best. **Claude and OpenAI-compatible services are tested only against stand-in servers, not a real account** (needs a key). The planted problems match the questions in the prompt, so real apps may score lower.

**Limits:** files over the size limit are skipped and listed. Results are kept until the app closes.

## Stage 2 — ACE Desktop Beta + Guard: Status

**Built. The beta `v0.2.0` is a draft release, waiting for a hands-on test.**

| Item                                                                                                                                                                    | Status                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Engine server `ace serve --desktop`: random port, `{port, token}` handshake on stdout, Tauri origins + CORS, exits when the app closes                                  | ✅ tested                                                               |
| Local project store + score history (`%APPDATA%\ace\projects.json`, `~/Library/Application Support/ace`, `~/.config/ace`; override `ACE_HOME`)                          | ✅                                                                      |
| UI: Projects list (score, last checked), drag-and-drop / folder picker (desktop) or path box (browser), Launch Check, History chart, Settings (privacy, data folder)    | ✅ verified in browser                                                  |
| `apps/desktop`: Tauri 2 shell — sidecar start/stop, `engine_info` command, tray (Open / Quit), close-to-tray, minimal capabilities, CSP                                 | ✅ written, ⏳ not compiled locally (no Rust here)                      |
| Installers (NSIS .exe, .msi, .dmg/.app, AppImage, .deb), unsigned, via `tauri-action`; draft GitHub Release on `v*` tags                                                | ✅ workflow written, ⏳ first run after push                            |
| ACE Guard Action: score + delta vs base branch, NEW-issue marking, PR comment (updated in place), job summary, inline annotations, SARIF, fail on new issues ≥ severity | ✅ tested on a simulated PR                                             |
| CI dogfoods Guard on this repo (`guard` job)                                                                                                                            | ✅ written                                                              |
| Markdown report (`renderMarkdown`) and inline suppressions (`// ace-ignore ACE-XXX-000`)                                                                                | ✅ tested                                                               |
| Tests: 20 passing; lint, typecheck, build green; ACE scores this repo 100/100                                                                                           | ✅                                                                      |
| Engine size                                                                                                                                                             | ⚠️ still ~160 MB raw / ~82 MB compressed — accepted for beta            |
| GitHub import (uses the GitHub CLI login), welcome screen with sample app                                                                                               | ✅ checked in the browser 2026-12-27                                    |
| Notifications and signed auto-updates in the desktop app                                                                                                                | 🟡 built; needs a look on a real desktop, and updates need two releases |
| Usability test with 5 users                                                                                                                                             | ⏳ needs people                                                         |
| AI review (own key / Ollama)                                                                                                                                            | ✅ see "AI review" below                                                |

**How to open the unsigned beta:** Windows — "More info → Run anyway" on the SmartScreen prompt. macOS — right-click the app → Open (or System Settings → Privacy & Security → Open Anyway). Linux — `chmod +x` the AppImage.

**Founder actions to finish Stage 2**

1. Create the GitHub repository and push `main` (CI then builds installers; push a `v0.2.0` tag for a draft release).
2. Optional: install Rust + MSVC Build Tools to run `pnpm --filter @ace/desktop dev` locally (see `apps/desktop/README.md`).
3. Rotate the prototype secrets (still outstanding).

## Stage 3 — Ship to AWS: Status

**Built and tested on real AWS from the command line.**

| Item                                                                                                                                                                                         | Status                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ActionRequest` + `Approval` schemas; allow-list of 6 action types with bounded parameters                                                                                                   | ✅                                                                                                                                                                                                                 |
| Policy engine: risk 1–4 per action type × environment; level 4 needs the target name typed; AI agents can never request level 4                                                              | ✅ tested                                                                                                                                                                                                          |
| Per-user Ed25519 approval key; signatures over canonical JSON                                                                                                                                | ✅ (file in the ACE data folder — moves to the OS keychain with the desktop app)                                                                                                                                   |
| Executor check `verifyAndConsume`: trusted key, signature, expiry, plan hash, policy re-check, single-use nonce                                                                              | ✅ tested (tampering, foreign key, changed plan, replay, expiry)                                                                                                                                                   |
| Hash-chained, append-only audit log with secret redaction (`ace audit --verify` detects edits and deletions)                                                                                 | ✅ tested                                                                                                                                                                                                          |
| CLI: `ace requests list/create/show/approve/reject`, `ace audit [--verify]`                                                                                                                  | ✅ tested end to end                                                                                                                                                                                               |
| `ace fix --apply` and the app's "Apply" now go through request → approval → verify → audit                                                                                                   | ✅                                                                                                                                                                                                                 |
| Merge-as-approval for CI deploys (plan hash committed in the PR), `.ace/deploys/` records, SNS alerts                                                                                        | ⏳ part 2                                                                                                                                                                                                          |
| `aws-bootstrap` module: GitHub OIDC, deploy role limited by a permission boundary (no IAM users/keys, no billing/org), private versioned S3 state bucket, ECR (immutable tags, keep last 10) | ✅ written, ⏳ real AWS                                                                                                                                                                                            |
| `aws-starter` module: App Runner (0.5 vCPU / 1 GB, 1–N instances, max capped), secrets from Secrets Manager by reference, health check                                                       | ✅ written, ⏳ real AWS                                                                                                                                                                                            |
| Planner: service, port, health route, secrets; **cost table with "runs 24/7" flags**; plan hash                                                                                              | ✅ tested                                                                                                                                                                                                          |
| Bundler: Dockerfile, .dockerignore, `ace.yaml` (resources + teardown), `infra/`, `ace-deploy.yml` (OIDC, build/push, apply, health check, automatic rollback)                                | ✅ tested                                                                                                                                                                                                          |
| `ace ship` (plan only) and `ace ship --write` (approval + audit path; never overwrites files); CI runs `tofu validate`                                                                       | ✅                                                                                                                                                                                                                 |
| `ace-runner` probe, SNS alerts, `.ace/deploys/` records, static sites, RDS option                                                                                                            | ⏳                                                                                                                                                                                                                 |
| First real deploy in the founder's AWS account + teardown                                                                                                                                    | ⏳                                                                                                                                                                                                                 |
| Approvals screen in the desktop app                                                                                                                                                          | ✅ 2026-12-22                                                                                                                                                                                                      |
| Desktop deploy wizard ("Go live" tab), same code as the command line                                                                                                                         | ✅ every step run against real AWS 2026-12-27, then everything was deleted. The run found and fixed: "Connected" shown after a teardown, the live address missing, and an app crash reported as a database problem |
| RDS Postgres                                                                                                                                                                                 | ⏭ left out: costs money all day; use a hosted database                                                                                                                                                             |

**Known limitations:** on Windows the key file's `600` mode is not enforced by NTFS (it sits in the per-user AppData folder). The audit log detects tampering but cannot prevent someone with file access from deleting the whole file; copies in `.ace/deploys/` and CI logs (part 2) cover that.

**AWS cost rule (founder decision):** before anything is created in AWS, list every resource, whether it runs 24/7, its monthly cost and how to delete it. `ace ship` prints exactly this table. Starter tier: $0 while idle on Lambda; the rest is storage costing cents. `tofu -chdir=infra/app destroy` stops all running costs.

**First real AWS test (2026-12-21):** `aws-bootstrap` applied cleanly in the founder's account (13 resources: OIDC, bounded deploy role, state bucket, ECR; storage only, ~$0). A $0.01 zero-spend budget alert was created. **`aws-starter` failed: AWS no longer lets new accounts create App Runner services** ("Account can't create new App Runner services"). The 4 partly created pieces were destroyed; no compute exists.

**Decision (2026-12-21): the starter tier runs on AWS Lambda** (container image + Lambda Web Adapter + public function URL). $0 while idle; always-free tier covers 1M requests and 400,000 GB-seconds per month. Secrets move from Secrets Manager ($0.40 each) to SSM Parameter Store (free).

**Second AWS test (2026-12-21): passed.** A test image was assembled and pushed to ECR without Docker, deployed with the new `aws-starter` module (7 resources), and answered `200` on its public HTTPS URL. Then the app and image were deleted. Spent: $0.00.

**Left in the founder's account (all idle, ~$0):** `ace-acetest` bootstrap (deploy role, state bucket, empty ECR repo, OIDC link) and the `ace-zero-spend` alert. Test workspace: `D:\Production-Grade\web-apps\_ace-aws-test`.

**Full pipeline test (2026-12-21): passed** — `.github/workflows/e2e-deploy.yml` builds ACE, runs `ace ship --write` on `evals/apps/hello-node`, logs in to AWS through GitHub OIDC (no stored keys), builds the generated Dockerfile (Lambda Web Adapter), pushes to ECR, deploys with the generated `infra/app` (S3 state backend), checks health, deploys version 2 to the same URL, then tears everything down. Cost $0. The first run found a real bug: GitHub now sends ID-based OIDC subjects (`repo:owner@id/name@id:...`); the bootstrap trust policy now accepts both forms and `ace ship` pins the repo IDs. Lambda re-creates its log group after teardown; the test now deletes it too.

**Secrets + rollback test (2026-12-21): passed.** The E2E run now also proves (1) a SecureString from SSM (`/ace/acetest/APP_SECRET`, free, kept as a test fixture) reaches the running app (checked by hash prefix, value never printed), and (2) a broken release (process exits on start) fails the health check and is rolled back to the previous image automatically, restoring version 2. Teardown leaves no Lambda, image or log group.

**More stacks (2026-12-22):** `evals/apps/` now has real Node, FastAPI and Next.js apps. CI (`ship-containers`) runs `ace ship --write` on each, builds the generated Dockerfile, starts it and checks `/api/health` and the home page. This found and fixed a false "no start command" blocker for Python apps.

**Approvals screen (2026-12-22):** the app has an Approvals tab. It lists pending requests from AI assistants or CI with risk level, environment, parameters and plan hash, and offers one-click Approve/Reject (level 4 needs the target name typed). It also shows the audit log with a live integrity check. It uses the same signing and audit path as `ace requests`. Tested in the browser: an approval was signed and logged, a rejection was logged, and the log verified intact.

**Deploy records (2026-12-22):** the generated `ace-deploy.yml` writes a JSON record per deploy (commit, actor, image, previous image, URL, health, rolled back, plan hash). It is shown on the run page and kept 90 days as an artifact. The real-AWS E2E test runs that exact script. Also fixed: the generated workflow now turns off the OpenTofu wrapper, which could corrupt `tofu output` values.

**Generated workflow run as written (2026-12-22): passed.** `evals/run-workflow.py` executes every `run:` step of the generated `ace-deploy.yml` with GitHub's rules for `if:` conditions, step outcomes and `$GITHUB_ENV`. The E2E test runs it against real AWS: build, push, secrets, remember image, deploy, health, rollback rule (correctly skipped), deploy record (`health: success`). `uses:` steps are the same actions the E2E job already ran. Cost $0, and everything is deleted afterwards.

**30-app deploy corpus (2026-12-22):** `evals/apps/` holds 30 real apps (Node: plain CJS/ESM, Express ×5 incl. pnpm/yarn/TypeScript/static, Fastify, Koa, Hono; Next.js: app router, pages router, src dir, standalone, pnpm, API-only; Python: FastAPI ×5 layouts, Flask ×3, stdlib), generated reproducibly by `evals/make-corpus.py`. Every app is planned in unit tests (no blockers, health route found). In CI, each one is shipped with `ace ship --write`, its generated container is built and started, and the health route and home page are checked. Four real ACE bugs were found and fixed: router-mounted health routes (`app.use('/api', router)`), FastAPI apps inside a package (`app.main:app`), build failures hidden by `|| true`, and `pnpm start` in a runtime image without pnpm. Every app has passed. Some runs see network or Docker flakes with 30 parallel builds, so builds retry with backoff.

**Alerts (2026-12-22): passed on real AWS.** Every app gets an SNS alert topic and 3 CloudWatch alarms: crashes/timeouts (Lambda `Errors`), 5+ server errors in 5 minutes (`Url5xxCount`) and throttling. They notify on alarm and on recovery. Email is optional through the repository variable `ACE_ALERT_EMAIL`, so it is never committed; AWS asks the user to confirm it once. A rollback also publishes a notice to the topic. Cost: free tier (10 alarms, 1,000 emails/month), then $0.10 per alarm-month; shown in the plan. The E2E test checks that all 3 alarms are wired to the topic and that teardown removes them.

**Static websites (tested on real AWS, 2026-12-22).** `ace ship` now handles Vite sites (React or plain JS) with no server: a private S3 bucket readable only by CloudFront, HTTPS, single-page-app route fallback, every build kept under `releases/<commit>` for 90 days, and rollback by copying the previous build back. No Dockerfile. Cost: $0 while idle (CloudFront free tier: 1 TB and 10M requests a month). The E2E job runs the generated `ace-deploy.yml` as written: release 1 live (home page and a client route), release 2 at the same address with the deploy record naming the previous release, then the generated rollback commands restore release 1, then everything is destroyed. CI builds both Vite samples and validates the static module.

**Database option (DynamoDB).** When an app uses `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` or `pynamodb`, `ace ship` adds a pay-per-request DynamoDB table (keys `pk`/`sk`, encrypted, $0 while idle, 25 GB always free), passes its name as `ACE_TABLE`, and lets only the app's own role read and write it. The deploy role's boundary allows only `ace-<app>-*` tables. Other databases (Postgres, MongoDB, Redis) still get a warning to keep the hosted database and add its URL as a secret. The E2E checks a visit counter in the real table, then destroys it.

**Incident diagnosis, local (`ace diagnose`).** Reads `/aws/lambda/ace-<app>` logs through the AWS CLI (user's own login, read-only, free API), matches 8 failure patterns, explains cause and fix, and links each to the nearest deploy record in `.ace/deploys/`. Exit code 3 when a critical failure is found, `--json` for scripts and agents. The real-AWS E2E checks it finds the deliberately broken release.

**Registry rate limits.** Amazon's public registry refuses shared CI machines at times (HTTP 429), which blocked container builds on 2026-12-24. The generated workflow now downloads the Lambda adapter from AWS's public Lambda layer (byte-identical, checked by SHA-256) and builds from that, falling back to the registry. No new permissions, nothing stored. ACE's own CI downloads it once, caches it and shares it with all container jobs.

**One-command setup (`ace connect`).** Replaces the manual steps after `ace ship --write`: checks the AWS and GitHub logins, shows the exact AWS changes, and with `--yes` applies them and sets the repository variables. It refuses any plan that deletes something. It also fixes a real bug: AWS allows one GitHub sign-in provider per account and ACE always tried to create it, so a second app in the same account would have failed. The provider is now shared and owned by no single app, so removing one app cannot break another. `infra/.gitignore` keeps provider downloads and state files out of the user's repo.

**Separate user repository (real AWS, 2026-12-24).** A small Express app in its own private repository was shipped with `ace ship --write`, `ace connect --yes` and `git push`: first deploy live in 1 minute, release 2 updated in place, a broken release 3 was rolled back while release 2 kept serving, and `ace diagnose` named the missing package. Everything was deleted afterwards. It found a bug no other test could: on an app's very first deploy, OpenTofu's "no outputs" warning was read as the previous image and the deploy failed. Fixed. Diagnosis now lists a known cause before the crash it leads to.

**Removing an app (`ace destroy`, real AWS 2026-12-24).** Lists exactly what would be deleted, warns when a database or site files would be lost, and deletes only when the app name is typed (`--confirm <app>`). `--all` also removes the deploy role, registry, state bucket and GitHub variables; it empties only the state bucket ACE made for that exact app. It works from the app's own OpenTofu state, so nothing else in the account is touched, and the shared GitHub sign-in provider stays. Tested on the separate app with a database: preview, wrong name refused, app removal, full removal, and set up again after removal.

**Still to test:** real users with their own apps and AWS accounts.

## Development Notes

- pnpm is provided by Corepack: run `corepack enable pnpm` once, then `pnpm install` and `pnpm check`.
- Try it: `pnpm build`, then `node packages/cli/dist/index.js check evals/corpus/next-leaky` or `... ui evals/corpus/next-leaky`.
- Desktop dev: `pnpm build`, then `pnpm --filter @ace/desktop dev` (needs Rust + Bun). Browser equivalent: `node packages/cli/dist/index.js ui`.
- Guard locally: build, then run `node packages/action/dist/index.js` with `GITHUB_WORKSPACE` set.
- Use in Claude Code: `claude mcp add ace -- node <repo>/packages/cli/dist/index.js mcp`.
- `pnpm-workspace.yaml` allows only `esbuild` to run install scripts (pnpm 12 supply-chain policy).
