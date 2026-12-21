import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runCheck } from './check.js';
import { applyFixes, planFixes } from './fix.js';
import { RULES } from './rules/index.js';

interface Expected {
  mustInclude: string[];
  mustNotInclude: string[];
  minScore?: number;
  maxScore?: number;
  serviceCount?: number;
  services?: Record<string, Record<string, unknown>>;
  autoFixRemoves?: string[];
}

const CORPUS = resolve(dirname(fileURLToPath(import.meta.url)), '../../../evals/corpus');
const fixtures = (await readdir(CORPUS, { withFileTypes: true }))
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

describe.each(fixtures)('eval fixture %s', (name) => {
  const dir = join(CORPUS, name);

  it('matches expected findings, score and services', async () => {
    const expected = JSON.parse(await readFile(join(dir, 'expected.json'), 'utf8')) as Expected;
    const { report, app } = await runCheck(dir);
    const found = new Set(report.findings.map((f) => f.ruleId));

    for (const id of expected.mustInclude) expect(found, `expected ${id}`).toContain(id);
    const forbidden = expected.mustNotInclude.includes('*')
      ? RULES.map((r) => r.id)
      : expected.mustNotInclude;
    for (const id of forbidden) {
      if (!expected.mustInclude.includes(id))
        expect(found, `did not expect ${id}`).not.toContain(id);
    }
    if (expected.minScore !== undefined)
      expect(report.score).toBeGreaterThanOrEqual(expected.minScore);
    if (expected.maxScore !== undefined)
      expect(report.score).toBeLessThanOrEqual(expected.maxScore);
    if (expected.serviceCount !== undefined)
      expect(app.services).toHaveLength(expected.serviceCount);
    for (const [svcName, props] of Object.entries(expected.services ?? {})) {
      expect(app.model.services[svcName], `service ${svcName}`).toMatchObject(props);
    }
    // Secrets must never appear unmasked in a report.
    expect(JSON.stringify(report)).not.toMatch(/Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z|S3cretPassw0rd/);
  });

  it('auto-fixes remove the expected findings', async () => {
    const expected = JSON.parse(await readFile(join(dir, 'expected.json'), 'utf8')) as Expected;
    if (!expected.autoFixRemoves?.length) return;
    const tmp = await mkdtemp(join(tmpdir(), `ace-eval-${name}-`));
    try {
      await cp(dir, tmp, { recursive: true });
      // Rules that touch the same file are applied in successive passes.
      for (let pass = 0; pass < 3; pass++) {
        const plan = await planFixes(await runCheck(tmp));
        if (plan.patches.length === 0) break;
        await applyFixes(tmp, plan.patches);
      }
      const after = new Set((await runCheck(tmp)).report.findings.map((f) => f.ruleId));
      for (const id of expected.autoFixRemoves)
        expect(after, `${id} should be fixed`).not.toContain(id);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
