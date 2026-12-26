import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { must, runTool } from './tools.js';

export interface GitHubRepo {
  name: string;
  description: string;
  private: boolean;
  updatedAt: string;
}

export interface GitHubStatus {
  /** The GitHub CLI holds the login (in the system keychain); ACE never sees the token. */
  state: 'missing' | 'signed-out' | 'ready';
  repos: GitHubRepo[];
}

export async function listRepos(): Promise<GitHubStatus> {
  const auth = await runTool('gh', ['auth', 'status', '--hostname', 'github.com']);
  if (auth.missing) return { state: 'missing', repos: [] };
  if (!auth.ok) return { state: 'signed-out', repos: [] };
  const json = await must(
    'gh',
    [
      'repo',
      'list',
      '--limit',
      '200',
      '--no-archived',
      '--json',
      'nameWithOwner,description,isPrivate,updatedAt',
    ],
    'Could not list your GitHub repositories.',
  );
  const repos = JSON.parse(json) as {
    nameWithOwner: string;
    description: string | null;
    isPrivate: boolean;
    updatedAt: string;
  }[];
  return {
    state: 'ready',
    repos: repos.map((r) => ({
      name: r.nameWithOwner,
      description: r.description ?? '',
      private: r.isPrivate,
      updatedAt: r.updatedAt,
    })),
  };
}

/** Folder for apps imported from GitHub. Override with ACE_PROJECTS. */
export const projectsDir = () => process.env.ACE_PROJECTS ?? join(homedir(), 'ACE Projects');

/** Downloads a repository and returns its folder. A folder that already exists is used as it is. */
export async function cloneRepo(repo: string): Promise<string> {
  const name = /^[A-Za-z0-9][A-Za-z0-9-]*\/([A-Za-z0-9_.-]+)$/.exec(repo)?.[1];
  if (!name || name === '.' || name === '..') throw new Error(`Not a GitHub repository: ${repo}`);
  const base = projectsDir();
  const dir = join(base, name);
  if (existsSync(dir)) {
    const config = await readFile(join(dir, '.git/config'), 'utf8').catch(() => '');
    const origin = /\[remote "origin"\][^[]*?url\s*=\s*(\S+)/.exec(config)?.[1] ?? '';
    const found = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(origin)?.[1];
    if (found?.toLowerCase() === repo.toLowerCase()) return dir;
    throw new Error(`${dir} already exists and is a different project. Rename or move it first.`);
  }
  await mkdir(base, { recursive: true });
  await must('gh', ['repo', 'clone', repo, dir], `Could not download ${repo}.`);
  return dir;
}
