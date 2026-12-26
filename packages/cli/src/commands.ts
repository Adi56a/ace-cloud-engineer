import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  applyFixes,
  detectApp,
  getRule,
  loadWorkspace,
  planFixes,
  RULES,
  renderBadge,
  renderHtml,
  renderSarif,
  renderText,
  runCheck,
  SEVERITIES,
} from '@ace/engine';
import type { Severity } from '@ace/schemas';
import { commitFiles, createBranch, isClean, isGitRepo, openPullRequest } from './git.js';

const out = (s: string) => process.stdout.write(s.endsWith('\n') ? s : `${s}\n`);
const err = (s: string) => process.stderr.write(s.endsWith('\n') ? s : `${s}\n`);
const useColor = () => process.stdout.isTTY === true && !process.env.NO_COLOR;

export interface CheckFlags {
  format: string;
  output?: string | undefined;
  failOn?: string | undefined;
  rules?: string[] | undefined;
  verbose?: boolean | undefined;
  online?: boolean | undefined;
}

export async function cmdCheck(path: string, flags: CheckFlags): Promise<number> {
  const { report } = await runCheck(path, { rules: flags.rules, online: flags.online });
  let text: string;
  switch (flags.format) {
    case 'json':
      text = JSON.stringify(report, null, 2);
      break;
    case 'sarif':
      text = renderSarif(report);
      break;
    case 'html':
      text = renderHtml(report);
      break;
    case 'text':
      text = renderText(report, { color: !flags.output && useColor(), verbose: flags.verbose });
      break;
    default:
      err(`Unknown format "${flags.format}". Use text, json, sarif or html.`);
      return 2;
  }
  if (flags.output) {
    await writeFile(resolve(flags.output), text, 'utf8');
    out(
      `Report written to ${flags.output} (score ${report.score}/100, ${report.findings.length} finding(s)).`,
    );
  } else {
    out(text);
  }
  if (flags.failOn) {
    if (!SEVERITIES.includes(flags.failOn as Severity)) {
      err(`--fail-on must be one of: ${SEVERITIES.join(', ')}`);
      return 2;
    }
    const threshold = SEVERITIES.indexOf(flags.failOn as Severity);
    if (report.findings.some((f) => SEVERITIES.indexOf(f.severity) <= threshold)) return 1;
  }
  return 0;
}

/** `ace badge [path]`: writes .ace/badge.svg and shows the line for the README. */
export async function cmdBadge(path: string): Promise<number> {
  const root = resolve(path);
  const { report } = await runCheck(root);
  if (report.notes?.length) {
    err(report.notes.join('\n'));
    return 1;
  }
  await mkdir(join(root, '.ace'), { recursive: true });
  await writeFile(join(root, '.ace/badge.svg'), renderBadge(report), 'utf8');
  out(`Wrote .ace/badge.svg (${report.score}/100). Add this line to your README and commit both:

![ACE check](.ace/badge.svg)

Run it again after changes, or let ACE Guard refresh the file (badge-file: .ace/badge.svg).`);
  return 0;
}

export interface FixFlags {
  apply?: boolean | undefined;
  branch?: string | undefined;
  pr?: boolean | undefined;
  ids?: string[] | undefined;
}

export async function cmdFix(path: string, flags: FixFlags): Promise<number> {
  const root = resolve(path);
  const result = await runCheck(root);
  const plan = await planFixes(result, flags.ids ?? []);
  if (plan.patches.length === 0) {
    out('Nothing to fix automatically. Run "ace check" to see guided fixes.');
    return 0;
  }
  out(plan.diff);
  out(`\n${plan.findingIds.length} finding(s) fixable, touching ${plan.patches.length} file(s).`);

  if (!flags.apply && !flags.branch && !flags.pr) {
    out(
      'Preview only. Re-run with --apply to write these changes, or --pr to open a pull request.',
    );
    return 0;
  }

  const branch = flags.branch ?? (flags.pr ? `ace/fixes-${Date.now().toString(36)}` : undefined);
  if (branch) {
    if (!(await isGitRepo(root))) {
      err('Not a git repository; use --apply instead of --branch/--pr.');
      return 2;
    }
    if (!(await isClean(root))) {
      err('Your working tree has uncommitted changes. Commit or stash them first.');
      return 2;
    }
    await createBranch(root, branch);
  }

  const { runApproved } = await import('./safety.js');
  const { sha256 } = await import('@ace/safety');
  const written = await runApproved(
    {
      type: 'fix.apply',
      environment: 'local',
      target: root,
      params: { findings: Math.max(1, plan.findingIds.length) },
      planHash: sha256(plan.diff),
      reason: 'ace fix --apply',
    },
    () => applyFixes(root, plan.patches),
  );
  out(`Applied fixes to: ${written.join(', ')}`);

  if (branch) {
    const rules = [...new Set(plan.findingIds.map((id) => id.split(':')[0]))].join(', ');
    await commitFiles(root, written, `fix: production readiness fixes from ACE (${rules})`);
    out(`Committed on branch ${branch}.`);
    if (flags.pr) {
      const body = `Automated production-readiness fixes generated locally by ACE.\n\nRules: ${rules}\n\nPlease review each change before merging.`;
      const url = await openPullRequest(root, branch, 'Production readiness fixes (ACE)', body);
      out(`Pull request: ${url}`);
    }
  }
  return 0;
}

export function cmdExplain(id: string | undefined): number {
  if (!id) {
    out('Rules:');
    for (const r of RULES) out(`  ${r.id}  ${r.severity.padEnd(8)} ${r.title}`);
    out('\nRun "ace explain <rule-id>" for details.');
    return 0;
  }
  const rule = getRule(id);
  if (!rule) {
    err(`Unknown rule "${id}". Run "ace explain" to list rules.`);
    return 1;
  }
  out(
    `${rule.id} · ${rule.title}\nPillar: ${rule.pillar} · Severity: ${rule.severity} · Fix: ${rule.fix}\n`,
  );
  out(`Why it matters:\n  ${rule.why}\n\nHow to fix:\n  ${rule.howToFix}`);
  return 0;
}

export async function cmdDetect(path: string): Promise<number> {
  const ws = await loadWorkspace(resolve(path));
  const app = await detectApp(ws);
  if (app.services.length === 0) {
    err(`No supported project found in ${ws.root}`);
    return 1;
  }
  out(JSON.stringify(app.model, null, 2));
  return 0;
}
