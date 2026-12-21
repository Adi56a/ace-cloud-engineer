# Contributing

1. `corepack enable pnpm && pnpm install`
2. Make your change in the relevant package under `packages/`.
3. Add or update tests next to the code (`*.test.ts`).
4. Run `pnpm check` (lint, typecheck, test, build) before opening a pull request.

Rules:

- Read [docs/SECURITY.md](docs/SECURITY.md) first. Never build shell commands from strings; use argument arrays.
- Never commit secrets. `.env` files are ignored by git; use `.env.example` for documentation.
- New readiness rules need a fixture in `evals/corpus` and an entry in [docs/standard](docs/standard/README.md).
