import type { Finding } from '@ace/schemas';
import { describe, expect, it } from 'vitest';
import { scoreFindings } from './score.js';

const f = (ruleId: string, severity: Finding['severity']): Finding => ({
  ruleId,
  severity,
  pillar: 'security',
  message: 'x',
  fixAvailable: false,
  status: 'open',
});

describe('scoreFindings', () => {
  it('is 100 with no findings', () => expect(scoreFindings([])).toBe(100));
  it('caps at 59 when a critical finding is open', () =>
    expect(scoreFindings([f('ACE-SEC-001', 'critical')])).toBe(59));
  it('counts each rule at most twice', () => {
    const many = Array.from({ length: 5 }, () => f('ACE-CFG-002', 'high'));
    expect(scoreFindings(many)).toBe(80);
  });
  it('ignores fixed findings', () => {
    expect(scoreFindings([{ ...f('ACE-SEC-001', 'critical'), status: 'fixed' }])).toBe(100);
  });
});

describe('inline suppression', () => {
  it('drops a finding only for the named rule on the next line', async () => {
    const { mkdtemp, writeFile, mkdir } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { runCheck } = await import('./check.js');
    const dir = await mkdtemp(join(tmpdir(), 'ace-sup-'));
    await mkdir(join(dir, 'src'));
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({ name: 'x', scripts: { start: 'node src/a.js' } }),
    );
    await writeFile(
      join(dir, 'src/a.js'),
      "// ace-ignore ACE-CFG-002 local tool\nconst a = 'http://localhost:3000';\n",
    );
    await writeFile(
      join(dir, 'src/b.js'),
      "// ace-ignore ACE-SEC-001\nconst b = 'http://localhost:4000';\n",
    );
    const { report } = await runCheck(dir, { rules: ['ACE-CFG-002'] });
    expect(report.findings.map((f) => f.file)).toEqual(['src/b.js']);
  });
});
