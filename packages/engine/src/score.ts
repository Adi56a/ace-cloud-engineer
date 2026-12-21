import type { Finding, Pillar, PillarScore, Severity } from '@ace/schemas';

export const PILLARS: readonly Pillar[] = [
  'security',
  'configuration',
  'reliability',
  'observability',
  'cost',
];
export const SEVERITIES: readonly Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

const PENALTY: Record<Severity, number> = { critical: 25, high: 10, medium: 4, low: 1, info: 0 };
const MAX_PER_RULE = 2;

/** Production Readiness Score as defined in docs/standard/README.md. */
export function scoreFindings(findings: readonly Finding[]): number {
  const open = findings.filter((f) => f.status === 'open');
  const perRule = new Map<string, number>();
  let score = 100;
  for (const f of open) {
    const n = perRule.get(f.ruleId) ?? 0;
    if (n >= MAX_PER_RULE) continue;
    perRule.set(f.ruleId, n + 1);
    score -= PENALTY[f.severity];
  }
  score = Math.max(0, score);
  if (open.some((f) => f.severity === 'critical')) score = Math.min(score, 59);
  return score;
}

export function pillarScores(findings: readonly Finding[]): PillarScore[] {
  return PILLARS.map((pillar) => {
    const inPillar = findings.filter((f) => f.pillar === pillar);
    return { pillar, score: scoreFindings(inPillar), findings: inPillar.length };
  });
}

export function severityCounts(findings: readonly Finding[]): Record<Severity, number> {
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>;
  for (const f of findings) counts[f.severity]++;
  return counts;
}

export function severityRank(s: Severity): number {
  return SEVERITIES.indexOf(s);
}
