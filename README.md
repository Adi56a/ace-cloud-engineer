# AI Cloud Engineer (ACE)

**The production engineer for apps built with AI.** ACE checks that your app is safe to launch, fixes what it finds as pull requests, ships it to infrastructure you own, and keeps it running.

> **Status:** Stage 0 (foundation). Nothing is released yet. See [docs/progress.md](docs/progress.md).

## Repository layout

```text
packages/
  schemas/   Shared Zod schemas (App Model, Finding)
  engine/    Core engine: detectors, rules, fixers, planner
  cli/       `ace` command-line tool (MCP server and `ace ui` arrive in Stage 1)
apps/        Desktop app (Stage 2) and control plane (Stage 4) will live here
docs/        Strategy, product, architecture, roadmap, security, progress
  standard/  Production Readiness Standard (rule catalogue)
  research/  Validation kit: interview guide, repo corpus log
evals/       Broken-app corpus and evaluation scenarios
```

## Development

Requirements: Node.js 22+ and pnpm (via Corepack).

```sh
corepack enable pnpm
pnpm install
pnpm check        # lint + typecheck + test + build
node packages/cli/dist/index.js detect path/to/project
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
