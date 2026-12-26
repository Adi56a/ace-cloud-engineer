import type { CheckReport } from '@ace/schemas';

export interface MarkdownOptions {
  /** Score of the base branch, to show the change. */
  baseScore?: number | undefined;
  /** Finding ids present on the base branch; others are marked as new. */
  baseFindingIds?: ReadonlySet<string> | undefined;
  /** Maximum findings to list. */
  limit?: number | undefined;
}

const ICON = { critical: '🔴', high: '🟣', medium: '🟠', low: '🔵', info: '⚪' } as const;

/** GitHub-flavored Markdown summary, used for PR comments and job summaries. */
export function renderMarkdown(report: CheckReport, opts: MarkdownOptions = {}): string {
  const limit = opts.limit ?? 30;
  const delta =
    opts.baseScore === undefined
      ? ''
      : report.score === opts.baseScore
        ? ' (no change)'
        : ` (${report.score > opts.baseScore ? '▲' : '▼'} from ${opts.baseScore})`;
  const lines: string[] = [];
  lines.push(`### ACE Launch Check: **${report.score}/100**${delta}`);
  lines.push('');
  lines.push(`| ${report.pillars.map((p) => p.pillar).join(' | ')} |`);
  lines.push(`|${report.pillars.map(() => ':-:').join('|')}|`);
  lines.push(`| ${report.pillars.map((p) => String(p.score)).join(' | ')} |`);
  lines.push('');
  for (const n of report.notes ?? []) lines.push(`> ⚠️ ${n}`, '');
  if (report.findings.length === 0) {
    lines.push('✅ No issues found by the current rules.');
  } else {
    const newCount = opts.baseFindingIds
      ? report.findings.filter((f) => f.id && !opts.baseFindingIds?.has(f.id)).length
      : undefined;
    lines.push(
      `**${report.findings.length} issue(s)**${newCount !== undefined ? `, ${newCount} introduced by this change` : ''}:`,
    );
    lines.push('');
    lines.push('| | Issue | Where |');
    lines.push('|---|---|---|');
    for (const f of report.findings.slice(0, limit)) {
      const isNew = opts.baseFindingIds && f.id && !opts.baseFindingIds.has(f.id) ? ' **NEW**' : '';
      const where = f.file ? `\`${f.file}${f.line ? `:${f.line}` : ''}\`` : (f.service ?? '');
      lines.push(
        `| ${ICON[f.severity]} ${f.severity} | ${escapeCell(f.message)} (${f.ruleId})${isNew} | ${where} |`,
      );
    }
    if (report.findings.length > limit)
      lines.push(`\n…and ${report.findings.length - limit} more.`);
    const fixable = report.findings.filter((f) => f.fixAvailable).length;
    if (fixable > 0)
      lines.push(`\n🔧 ${fixable} can be fixed automatically: run \`ace fix\` locally.`);
  }
  lines.push('');
  lines.push(
    `<sub>Checked locally in CI by ACE ${report.tool.version}. No code was uploaded.</sub>`,
  );
  return lines.join('\n');
}

function escapeCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}
