import type { CheckReport, Severity } from '@ace/schemas';
import { RULES } from '../rules/index.js';

const LEVEL: Record<Severity, 'error' | 'warning' | 'note'> = {
  critical: 'error',
  high: 'error',
  medium: 'warning',
  low: 'note',
  info: 'note',
};

/** SARIF 2.1.0 output, for GitHub code scanning and other tools. */
export function renderSarif(report: CheckReport): string {
  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'ACE',
            version: report.tool.version,
            rules: RULES.map((r) => ({
              id: r.id,
              name: r.title,
              shortDescription: { text: r.title },
              fullDescription: { text: r.why },
              help: { text: r.howToFix },
              defaultConfiguration: { level: LEVEL[r.severity] },
              properties: { pillar: r.pillar, severity: r.severity },
            })),
          },
        },
        results: report.findings.map((f) => ({
          ruleId: f.ruleId,
          level: LEVEL[f.severity],
          message: { text: f.message },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: f.file ?? 'package.json' },
                ...(f.line ? { region: { startLine: f.line } } : {}),
              },
            },
          ],
          partialFingerprints: { aceFindingId: f.id ?? f.ruleId },
        })),
      },
    ],
  };
  return JSON.stringify(sarif, null, 2);
}
