# ACE Guard (GitHub Action)

Runs the ACE Production Readiness check on every pull request. It runs in your own GitHub Actions minutes, and your code never leaves GitHub.

- Posts a comment with the score, the change from the base branch, and the issues this PR introduces.
- Fails the check when the PR introduces issues at or above a severity (default: `critical`).
- Writes SARIF so issues appear in GitHub's **Security → Code scanning** tab and inline on the PR.

## Usage

```yaml
# .github/workflows/ace-guard.yml
name: ACE Guard
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
  pull-requests: write # PR comment
  security-events: write # SARIF upload
jobs:
  guard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - id: ace
        uses: <owner>/<repo>/packages/action@main # replace once published
        with:
          fail-on: high
      - if: always()
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: ${{ steps.ace.outputs.sarif-file }}
```

## Inputs

| Input        | Default             | Meaning                                               |
| ------------ | ------------------- | ----------------------------------------------------- |
| `path`       | `.`                 | Project directory                                     |
| `fail-on`    | `critical`          | Fail at or above this severity (`none` to never fail) |
| `only-new`   | `true`              | Only issues introduced by the PR can fail the check   |
| `comment`    | `true`              | Post/update a PR comment                              |
| `sarif-file` | `ace-results.sarif` | SARIF output path                                     |

Outputs: `score`, `base-score`, `new-issues`, `sarif-file`.

`dist/index.js` is a bundled build (`pnpm --filter @ace/action build`) and must be committed for releases.
