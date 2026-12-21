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
