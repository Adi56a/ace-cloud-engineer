import { resolve } from 'node:path';
import { type CheckReport, Finding } from '@ace/schemas';
import { type DetectedApp, detectApp, filesOfService } from './detect.js';
import { type RawFinding, RULES, type Rule, type RuleContext } from './rules/index.js';
import { pillarScores, scoreFindings, severityCounts, severityRank } from './score.js';
import { ENGINE_VERSION } from './version.js';
import { loadWorkspace, type Workspace } from './workspace.js';

export interface CheckOptions {
  /** Only run these rule IDs. */
  rules?: readonly string[] | undefined;
  /** Also look up package versions on osv.dev. Sends package names and versions, never code. */
  online?: boolean | undefined;
}

export interface CheckResult {
  report: CheckReport;
  app: DetectedApp;
  /** Internal: raw findings by finding id, used by the fixer. */
  raw: Map<string, { rule: Rule; finding: RawFinding }>;
  ctx: RuleContext;
}

export async function runCheck(path: string, opts: CheckOptions = {}): Promise<CheckResult> {
  const started = Date.now();
  const root = resolve(path);
  const ws = await loadWorkspace(root);
  const app = await detectApp(ws);
  const ctx: RuleContext = {
    ws,
    app,
    online: opts.online === true,
    filesOf: (svc) => filesOfService(ws, svc.service.path, app.services),
  };

  const selected = opts.rules?.length
    ? RULES.filter((r) => opts.rules?.some((id) => id.toUpperCase() === r.id))
    : RULES;

  const notes: string[] = [];
  if (app.services.length === 0)
    notes.push(
      'No app was recognised in this folder, so most checks did not run. Choose the folder that contains package.json or requirements.txt.',
    );
  const findings: Finding[] = [];
  const raw = new Map<string, { rule: Rule; finding: RawFinding }>();
  for (const rule of selected) {
    let reported: RawFinding[];
    try {
      reported = await rule.check(ctx);
    } catch (e) {
      // Without internet the local checks are still worth showing, but say what is missing.
      if (!rule.online) throw e;
      notes.push(
        `Packages were not checked for known security holes: osv.dev could not be reached (${e instanceof Error ? e.message : String(e)}).`,
      );
      continue;
    }
    for (const f of reported) {
      if (await isSuppressed(ws, rule.id, f)) continue;
      const id = [rule.id, f.file ?? f.service ?? '', f.line ?? ''].join(':');
      if (raw.has(id)) continue;
      raw.set(id, { rule, finding: f });
      findings.push(
        Finding.parse({
          id,
          ruleId: rule.id,
          pillar: rule.pillar,
          severity: f.severity ?? rule.severity,
          title: rule.title,
          service: f.service,
          file: f.file,
          line: f.line,
          message: f.message,
          evidence: f.evidence,
          fixAvailable: rule.fix === 'auto' && Boolean(rule.applyFix) && f.fixable !== false,
        }),
      );
    }
  }
  findings.sort(
    (a, b) =>
      severityRank(a.severity) - severityRank(b.severity) ||
      a.ruleId.localeCompare(b.ruleId) ||
      (a.file ?? '').localeCompare(b.file ?? ''),
  );

  const report: CheckReport = {
    version: 1,
    tool: { name: 'ace', version: ENGINE_VERSION },
    root,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    filesScanned: ws.files.length,
    score: scoreFindings(findings),
    pillars: pillarScores(findings),
    counts: severityCounts(findings),
    findings,
    ...(notes.length ? { notes } : {}),
  };
  return { report, app, raw, ctx };
}

/**
 * Inline suppression: `// ace-ignore ACE-CFG-002 reason` on the finding's line or the line above.
 * The rule id is required so one comment cannot silence everything.
 */
async function isSuppressed(ws: Workspace, ruleId: string, f: RawFinding): Promise<boolean> {
  if (!f.file || !f.line) return false;
  const text = await ws.read(f.file);
  if (!text) return false;
  const lines = text.split('\n');
  return [lines[f.line - 1], lines[f.line - 2]].some(
    (l) => l !== undefined && new RegExp(`ace-ignore\\s+${ruleId}\\b`).test(l),
  );
}
