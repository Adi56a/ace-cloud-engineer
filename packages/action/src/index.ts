import { execFile } from 'node:child_process';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { renderBadge, renderMarkdown, renderSarif, runCheck, SEVERITIES } from '@ace/engine';
import type { CheckReport, Severity } from '@ace/schemas';

const MARKER = '<!-- ace-guard -->';

function input(name: string, fallback: string): string {
  const v = process.env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`];
  return v === undefined || v === '' ? fallback : v.trim();
}

/** Look up package versions on osv.dev (names and versions only). */
const ONLINE = input('online', 'false') === 'true';

async function setOutput(name: string, value: string | number): Promise<void> {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function git(args: string[], cwd: string): Promise<string> {
  return new Promise((ok, fail) =>
    execFile('git', args, { cwd, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) =>
      err ? fail(new Error(`git ${args[0]} failed: ${stderr || err.message}`)) : ok(stdout.trim()),
    ),
  );
}

interface PullRequestEvent {
  pull_request?: { number: number; base: { sha: string } };
}

async function readEvent(): Promise<PullRequestEvent> {
  const path = process.env.GITHUB_EVENT_PATH;
  if (!path) return {};
  try {
    return JSON.parse(await readFile(path, 'utf8')) as PullRequestEvent;
  } catch {
    return {};
  }
}

/** Check the base commit in a temporary worktree so the PR's score change can be shown. */
async function checkBase(
  workspace: string,
  sha: string,
  subdir: string,
): Promise<CheckReport | null> {
  const dir = await mkdtemp(join(tmpdir(), 'ace-base-'));
  try {
    await git(['fetch', '--no-tags', '--depth=1', 'origin', sha], workspace).catch(() => undefined);
    await git(['worktree', 'add', '--detach', dir, sha], workspace);
    return (await runCheck(join(dir, subdir), { online: ONLINE })).report;
  } catch (e) {
    console.log(
      `::warning::Could not check the base branch (${e instanceof Error ? e.message : String(e)}). Showing absolute results only.`,
    );
    return null;
  } finally {
    await git(['worktree', 'remove', '--force', dir], workspace).catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  }
}

async function upsertComment(token: string, prNumber: number, body: string): Promise<void> {
  const repo = process.env.GITHUB_REPOSITORY;
  const api = process.env.GITHUB_API_URL ?? 'https://api.github.com';
  if (!repo) return;
  const headers = {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'content-type': 'application/json',
    'x-github-api-version': '2022-11-28',
  };
  const list = await fetch(`${api}/repos/${repo}/issues/${prNumber}/comments?per_page=100`, {
    headers,
  });
  if (!list.ok) throw new Error(`listing comments failed (${list.status})`);
  const existing = ((await list.json()) as { id: number; body?: string }[]).find((c) =>
    c.body?.includes(MARKER),
  );
  const url = existing
    ? `${api}/repos/${repo}/issues/comments/${existing.id}`
    : `${api}/repos/${repo}/issues/${prNumber}/comments`;
  const res = await fetch(url, {
    method: existing ? 'PATCH' : 'POST',
    headers,
    body: JSON.stringify({ body: `${MARKER}\n${body}` }),
  });
  if (!res.ok) throw new Error(`posting comment failed (${res.status})`);
}

async function main(): Promise<number> {
  const workspace = process.env.GITHUB_WORKSPACE ?? process.cwd();
  const subdir = input('path', '.');
  const failOn = input('fail-on', 'critical').toLowerCase();
  const onlyNew = input('only-new', 'true') === 'true';
  const comment = input('comment', 'true') === 'true';
  const sarifFile = resolve(workspace, input('sarif-file', 'ace-results.sarif'));
  const token = input('github-token', '');

  if (failOn !== 'none' && !SEVERITIES.includes(failOn as Severity)) {
    console.log(`::error::fail-on must be one of ${SEVERITIES.join(', ')} or none`);
    return 2;
  }

  const { report } = await runCheck(resolve(workspace, subdir), { online: ONLINE });
  await writeFile(sarifFile, renderSarif(report), 'utf8');
  const badge = input('badge-file', '');
  if (badge) {
    await mkdir(dirname(resolve(workspace, badge)), { recursive: true });
    await writeFile(resolve(workspace, badge), renderBadge(report), 'utf8');
  }

  const event = await readEvent();
  const pr = event.pull_request;
  const base = pr ? await checkBase(workspace, pr.base.sha, subdir) : null;
  const baseIds = base ? new Set(base.findings.map((f) => f.id ?? '')) : undefined;
  const newFindings = baseIds
    ? report.findings.filter((f) => f.id && !baseIds.has(f.id))
    : report.findings;

  const markdown = renderMarkdown(report, { baseScore: base?.score, baseFindingIds: baseIds });
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  console.log(
    `ACE score: ${report.score}/100${base ? ` (base ${base.score})` : ''}, ${report.findings.length} issue(s), ${newFindings.length} new.`,
  );

  for (const f of report.findings) {
    const level =
      f.severity === 'critical' || f.severity === 'high'
        ? 'error'
        : f.severity === 'medium'
          ? 'warning'
          : 'notice';
    const file = f.file
      ? `file=${join(subdir, f.file).replace(/\\/g, '/')}${f.line ? `,line=${f.line}` : ''},`
      : '';
    console.log(`::${level} ${file}title=${f.ruleId}::${f.message}`);
  }

  await setOutput('score', report.score);
  await setOutput('base-score', base?.score ?? '');
  await setOutput('new-issues', newFindings.length);
  await setOutput('sarif-file', sarifFile);

  if (comment && pr && token) {
    try {
      await upsertComment(token, pr.number, markdown);
    } catch (e) {
      console.log(
        `::warning::Could not comment on the pull request (${e instanceof Error ? e.message : String(e)}). Give the job "pull-requests: write" permission.`,
      );
    }
  }

  if (failOn === 'none') return 0;
  const threshold = SEVERITIES.indexOf(failOn as Severity);
  const blocking = (onlyNew && baseIds ? newFindings : report.findings).filter(
    (f) => SEVERITIES.indexOf(f.severity) <= threshold,
  );
  if (blocking.length > 0) {
    console.log(
      `::error::ACE Guard: ${blocking.length} ${onlyNew && baseIds ? 'new ' : ''}issue(s) at or above "${failOn}".`,
    );
    return 1;
  }
  return 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e: unknown) => {
    console.log(`::error::ACE Guard failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  },
);
