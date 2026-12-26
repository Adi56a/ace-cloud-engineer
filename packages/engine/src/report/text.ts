import type { CheckReport, Severity } from '@ace/schemas';
import { getRule } from '../rules/index.js';

export interface TextOptions {
  color?: boolean | undefined;
  /** Include the "why it matters" text for each rule. */
  verbose?: boolean | undefined;
}

export function renderText(report: CheckReport, opts: TextOptions = {}): string {
  const c = colors(opts.color ?? false);
  const sevColor: Record<Severity, (s: string) => string> = {
    critical: c.red,
    high: c.magenta,
    medium: c.yellow,
    low: c.cyan,
    info: c.dim,
  };
  const scoreColor = report.score >= 80 ? c.green : report.score >= 60 ? c.yellow : c.red;
  const lines: string[] = [];
  lines.push('');
  lines.push(`${c.bold('ACE Launch Check')}  ${c.dim(report.root)}`);
  lines.push('');
  lines.push(
    `  Production Readiness Score: ${c.bold(scoreColor(`${report.score}/100`))}  ${verdict(report.score)}`,
  );
  lines.push(
    `  ${report.pillars.map((p) => `${p.pillar} ${p.findings === 0 ? c.green(String(p.score)) : scoreColor(String(p.score))}`).join(c.dim(' · '))}`,
  );
  lines.push('');

  for (const n of report.notes ?? []) lines.push(`  ${c.yellow('NOTE')}     ${n}`);

  if (report.findings.length === 0) {
    lines.push(c.green('  No issues found by the current rules.'));
  }

  let lastRule = '';
  for (const f of report.findings) {
    if (f.ruleId !== lastRule) {
      lastRule = f.ruleId;
      const rule = getRule(f.ruleId);
      lines.push(
        `  ${sevColor[f.severity](f.severity.toUpperCase().padEnd(8))} ${c.bold(f.title ?? f.ruleId)} ${c.dim(f.ruleId)}`,
      );
      if (opts.verbose && rule) lines.push(`           ${c.dim(rule.why)}`);
    }
    const loc = f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : (f.service ?? '');
    lines.push(
      `           • ${f.message}${loc && !f.message.includes(loc) ? c.dim(`  (${loc})`) : ''}${f.fixAvailable ? c.green('  [auto-fix]') : ''}`,
    );
  }

  lines.push('');
  const counts = Object.entries(report.counts)
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${n} ${s}`)
    .join(', ');
  lines.push(
    c.dim(
      `  ${report.filesScanned} files scanned in ${report.durationMs} ms${counts ? ` · ${counts}` : ''}`,
    ),
  );
  const fixable = report.findings.filter((f) => f.fixAvailable).length;
  if (fixable > 0)
    lines.push(
      `  ${c.green(`${fixable} issue(s) can be fixed automatically:`)} run ${c.bold('ace fix')} to preview.`,
    );
  if (report.findings.length > 0)
    lines.push(`  Explain a rule: ${c.bold('ace explain <rule-id>')}`);
  lines.push('');
  return lines.join('\n');
}

function verdict(score: number): string {
  if (score >= 90) return 'Ready to launch';
  if (score >= 75) return 'Nearly ready';
  if (score >= 60) return 'Needs work before launch';
  return 'Not ready: fix critical issues first';
}

function colors(on: boolean) {
  const wrap = (code: number) => (s: string) => (on ? `\x1b[${code}m${s}\x1b[0m` : s);
  return {
    bold: wrap(1),
    dim: wrap(2),
    red: wrap(31),
    green: wrap(32),
    yellow: wrap(33),
    magenta: wrap(35),
    cyan: wrap(36),
  };
}
