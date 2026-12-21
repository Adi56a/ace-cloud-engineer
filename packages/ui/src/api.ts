import type { CheckReport, FixKind, Pillar, Severity } from '@ace/schemas';
import { engineInfo, isDesktop } from './desktop';

export interface RuleInfo {
  id: string;
  title: string;
  why: string;
  howToFix: string;
  fix: FixKind;
  severity: Severity;
  pillar: Pillar;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  addedAt: string;
  lastScore?: number;
  lastCheckedAt?: string;
}

export interface HistoryEntry {
  at: string;
  score: number;
  counts: Record<Severity, number>;
}

export interface Info {
  version: string;
  mode: 'desktop' | 'browser';
  initialProjectId: string | null;
  dataDir: string;
}

export interface FixPreview {
  diff: string;
  findingIds: string[];
  files: string[];
}

interface Connection {
  base: string;
  token: string;
}

/** Browser mode: the token is in the URL hash. Desktop mode: the shell tells us. */
const hashParams = (() => {
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (params.has('token')) window.history.replaceState(null, '', window.location.pathname);
  return params;
})();

let connection: Promise<Connection> | null = null;

function connect(): Promise<Connection> {
  connection ??= isDesktop
    ? // ace-ignore ACE-CFG-002 the desktop engine always runs on this computer (loopback only)
      engineInfo().then(({ port, token }) => ({ base: `http://127.0.0.1:${port}`, token }))
    : Promise.resolve({ base: '', token: hashParams.get('token') ?? '' });
  return connection;
}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const { base, token } = await connect();
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'x-ace-token': token,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

export const api = {
  canConnect: () => isDesktop || hashParams.has('token'),
  initialProject: () => hashParams.get('project'),
  info: () => call<Info>('/api/info'),
  rules: () => call<RuleInfo[]>('/api/rules'),
  projects: () => call<Project[]>('/api/projects'),
  addProject: (path: string) => call<Project>('/api/projects', 'POST', { path }),
  removeProject: (id: string) => call<{ removed: string }>(`/api/projects/${id}`, 'DELETE'),
  report: (id: string) =>
    call<{ project: Project; report: CheckReport }>(`/api/projects/${id}/report`),
  history: (id: string) => call<HistoryEntry[]>(`/api/projects/${id}/history`),
  previewFix: (id: string, ids: string[]) =>
    call<FixPreview>(`/api/projects/${id}/fix/preview`, 'POST', { ids }),
  applyFix: (id: string, ids: string[]) =>
    call<{ written: string[]; findingIds: string[] }>(`/api/projects/${id}/fix/apply`, 'POST', {
      ids,
    }),
};
