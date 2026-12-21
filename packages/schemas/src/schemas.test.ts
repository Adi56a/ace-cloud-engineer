import { describe, expect, it } from 'vitest';
import { AppModel, Finding } from './index.js';

describe('Finding', () => {
  it('accepts a valid finding and applies defaults', () => {
    const f = Finding.parse({
      ruleId: 'ACE-SEC-001',
      pillar: 'security',
      severity: 'critical',
      message: 'Secret key bundled into client code',
    });
    expect(f.status).toBe('open');
    expect(f.fixAvailable).toBe(false);
  });

  it('rejects a malformed rule id', () => {
    expect(() =>
      Finding.parse({ ruleId: 'sec1', pillar: 'security', severity: 'low', message: 'x' }),
    ).toThrow();
  });
});

describe('AppModel', () => {
  it('accepts a minimal model and fills defaults', () => {
    const m = AppModel.parse({
      version: 1,
      name: 'demo',
      services: { web: { path: '.', stack: 'nextjs', confidence: 0.9 } },
    });
    expect(m.services.web?.env).toEqual([]);
    expect(m.monorepo).toBe(false);
  });
});
