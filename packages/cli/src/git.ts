import { execFile } from 'node:child_process';

/** Run a command with an argument array (never through a shell). */
export function run(
  cmd: string,
  args: readonly string[],
  cwd: string,
): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { cwd, windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
      (err, stdout, stderr) => {
        resolve({ ok: !err, out: `${stdout}${stderr}`.trim() });
      },
    );
  });
}

const BRANCH_RE = /^[A-Za-z0-9._/-]{1,100}$/;

export async function isGitRepo(cwd: string): Promise<boolean> {
  return (await run('git', ['rev-parse', '--is-inside-work-tree'], cwd)).ok;
}

export async function isClean(cwd: string): Promise<boolean> {
  const r = await run('git', ['status', '--porcelain'], cwd);
  return r.ok && r.out === '';
}

export async function createBranch(cwd: string, name: string): Promise<void> {
  if (!BRANCH_RE.test(name) || name.includes('..') || name.startsWith('-')) {
    throw new Error(`Invalid branch name: ${name}`);
  }
  const r = await run('git', ['checkout', '-b', name], cwd);
  if (!r.ok) throw new Error(`git checkout -b failed: ${r.out}`);
}

export async function commitFiles(
  cwd: string,
  files: readonly string[],
  message: string,
): Promise<void> {
  const add = await run('git', ['add', '--', ...files], cwd);
  if (!add.ok) throw new Error(`git add failed: ${add.out}`);
  const commit = await run('git', ['commit', '-m', message], cwd);
  if (!commit.ok) throw new Error(`git commit failed: ${commit.out}`);
}

/** Push the branch and open a PR with the GitHub CLI, if available. */
export async function openPullRequest(
  cwd: string,
  branch: string,
  title: string,
  body: string,
): Promise<string> {
  if (!(await run('gh', ['--version'], cwd)).ok) {
    throw new Error(
      'GitHub CLI (gh) is not installed. Push the branch and open the pull request manually.',
    );
  }
  const push = await run('git', ['push', '-u', 'origin', branch], cwd);
  if (!push.ok) throw new Error(`git push failed: ${push.out}`);
  const pr = await run(
    'gh',
    ['pr', 'create', '--title', title, '--body', body, '--head', branch],
    cwd,
  );
  if (!pr.ok) throw new Error(`gh pr create failed: ${pr.out}`);
  return pr.out.split('\n').pop() ?? '';
}

/** owner/repo of the `origin` remote on GitHub, if any. */
export async function originRepository(cwd: string): Promise<string | undefined> {
  const { execFile } = await import('node:child_process');
  const url = await new Promise<string>((ok) =>
    execFile('git', ['remote', 'get-url', 'origin'], { cwd }, (e, stdout) =>
      ok(e ? '' : stdout.trim()),
    ),
  );
  return /github\.com[:/]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/.exec(url)?.[1];
}
