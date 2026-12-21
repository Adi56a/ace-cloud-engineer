# Evals

Evaluation data that keeps ACE's rules, fixes and (later) AI diagnosis honest.

- `corpus/`: minimal fixture apps, one folder per scenario, named `<rule-id>-<pass|fail>-<short-name>` (e.g. `ACE-SEC-002-fail-next-public-openai-key`). Each folder holds the smallest app that triggers (or correctly avoids) the rule, plus an `expected.json` listing the findings ACE must report.
- Fixtures must never contain real secrets. Use obviously fake values like `sk-test-FAKE0000`.

Stage 1 wires these fixtures into the engine's test suite.
