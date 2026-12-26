# AI Cloud Engineer (ACE)

**The production engineer for apps built with AI.** ACE checks that your app is safe to launch, fixes what it finds as pull requests, ships it to infrastructure you own, and keeps it running.

> **Status:** Stage 1 (Launch Check) pre-release. Not published yet. See [docs/progress.md](docs/progress.md).

## Repository layout

```text
packages/
  schemas/   Shared Zod schemas (App Model, Finding)
  engine/    Core engine: detectors, rules, fixers, planner
  cli/       `ace` command-line tool, MCP server and `ace ui` server
  ui/        Visual interface (React + Tailwind), shared by `ace ui` and the desktop app
  action/    ACE Guard GitHub Action
apps/
  desktop/   ACE Desktop (Tauri 2); the control plane (Stage 4) will live here too
docs/        Strategy, product, architecture, roadmap, security, progress
  standard/  Production Readiness Standard (rule catalogue)
  research/  Validation kit: interview guide, repo corpus log
evals/       Broken-app corpus and evaluation scenarios
```

## What it does today

```sh
ace check [path]          # Production Readiness Score + findings (text, json, sarif, html)
ace fix [path]            # preview automatic fixes; --apply, --branch or --pr to apply
ace explain [rule-id]     # plain-language explanation of a rule
ace ui [path]             # visual interface in your browser (local only)
ace mcp                   # tools for Claude Code, Cursor and other MCP agents
```

- **ACE Desktop** (beta): a desktop app with a projects list, drag-and-drop, fixes with preview, and score history. Windows, macOS and Linux installers are built in CI (`apps/desktop`).
- **ACE Guard**: a GitHub Action that scores every pull request, comments with the score change, marks new issues and can block merges (`packages/action`).

Everything runs on your computer. Code is only sent out if you set up an online AI review and confirm it (see `ace ai`).

## Development

Requirements: Node.js 22+ and pnpm (via Corepack).

```sh
corepack enable pnpm
pnpm install
pnpm check        # lint + typecheck + test + build
node packages/cli/dist/index.js check evals/corpus/next-leaky
```

## Documentation

| Document                             | What it covers                                        |
| ------------------------------------ | ----------------------------------------------------- |
| [STRATEGY](docs/STRATEGY.md)         | Market, competitors, business model, zero-budget plan |
| [PROJECT](docs/PROJECT.md)           | Product definition                                    |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Tech stack and system design                          |
| [ROADMAP](docs/ROADMAP.md)           | Stages and proof gates                                |
| [SECURITY](docs/SECURITY.md)         | Security and AI-safety rules                          |
| [progress](docs/progress.md)         | Current state and next actions                        |

## License

Open-source components are licensed under [Apache-2.0](LICENSE).
