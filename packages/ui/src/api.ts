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

export type AIProviderId = 'ollama' | 'claude' | 'openai-compatible';
export interface AIChoice {
  provider: AIProviderId;
  model: string;
  baseUrl?: string;
}
export interface AIStatus {
  config: AIChoice | null;
  local: boolean | null;
  keySaved: boolean;
  canSaveKey: boolean;
  /** null: Ollama is not running. */
  ollamaModels: string[] | null;
  claudeModels: { id: string; label: string; input: number; output: number }[];
  defaults: Record<AIProviderId, string>;
}
export interface AIPreview {
  digest: string;
  local: boolean;
  model: string;
  host: string | null;
  files: string[];
  skipped: string[];
  redactions: number;
  cost: { typical: number; max: number } | null;
}
export interface AIJob {
  state: 'running' | 'done' | 'failed';
  done: number;
  total: number;
  error?: string;
  review?: {
    at: string;
    model: string;
    findings: {
      file: string;
      line: number;
      quote: string;
      title: string;
      severity: Severity;
      pillar: Pillar;
      problem: string;
      fix: string;
      confidence: 'high' | 'medium' | 'low';
    }[];
    discarded: number;
    filesReviewed: number;
    filesSkipped: string[];
    cost: number | null;
  };
}

export interface GitHubStatus {
  state: 'missing' | 'signed-out' | 'ready';
  repos: { name: string; description: string; private: boolean; updatedAt: string }[];
}
export type ToolState = 'ready' | 'signed-out' | 'missing';
export interface ShipView {
  plan: {
    appName: string;
    region: string;
    planHash: string;
    service: { name: string; stack: string };
    secrets: string[];
    resources: {
      name: string;
      aws: string;
      purpose: string;
      keepsRunning: boolean;
      monthlyUsd: { min: number; max: number };
      note?: string;
    }[];
    monthly: { min: number; max: number };
    warnings: string[];
    blockers: string[];
  };
  repo: string | null;
  tools: Record<'aws' | 'gh' | 'tofu', ToolState>;
  written: boolean;
  connected: boolean;
  url: string | null;
}
export interface DiagnoseResult {
  app: string;
  hours: number;
  lines: number | null;
  findings: { title: string; severity: string; cause: string; fix: string; count: number }[];
}

export interface ActionRequestView {
  id: string;
  type: string;
  environment: 'local' | 'preview' | 'production';
  target: string;
  params: Record<string, string | number | boolean>;
  planHash: string;
  reason: string;
  requestedBy: 'human' | 'agent' | 'ci';
  risk: 1 | 2 | 3 | 4;
  riskLabel: string;
  createdAt: string;
  expiresAt: string;
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'failed';
  expired: boolean;
  approvedBy?: string;
}

export interface AuditView {
  intact: boolean;
  brokenAt: number | null;
  total: number;
  entries: { seq: number; at: string; event: string; data: Record<string, unknown> }[];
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
  addSample: () => call<Project>('/api/sample', 'POST', {}),
  github: () => call<GitHubStatus>('/api/github'),
  importRepo: (repo: string) => call<Project>('/api/github/import', 'POST', { repo }),
  ship: (id: string) => call<ShipView>(`/api/projects/${id}/ship`),
  shipWrite: (id: string, planHash: string) =>
    call<{ written: string[]; kept: string[] }>(`/api/projects/${id}/ship/write`, 'POST', {
      planHash,
    }),
  /** Without a digest this only shows the changes. */
  shipConnect: (id: string, digest?: string) =>
    call<{ digest: string; connected: boolean; output: string }>(
      `/api/projects/${id}/ship/connect`,
      'POST',
      digest ? { digest } : {},
    ),
  diagnose: (id: string) => call<DiagnoseResult>(`/api/projects/${id}/ship/diagnose`, 'POST', {}),
  removeProject: (id: string) => call<{ removed: string }>(`/api/projects/${id}`, 'DELETE'),
  report: (id: string, online = false) =>
    call<{ project: Project; report: CheckReport }>(
      `/api/projects/${id}/report${online ? '?online=1' : ''}`,
    ),
  history: (id: string) => call<HistoryEntry[]>(`/api/projects/${id}/history`),
  previewFix: (id: string, ids: string[]) =>
    call<FixPreview>(`/api/projects/${id}/fix/preview`, 'POST', { ids }),
  ai: () => call<AIStatus>('/api/ai'),
  saveAI: (config: AIChoice, key?: string) =>
    call<AIStatus>('/api/ai', 'POST', { config, ...(key ? { key } : {}) }),
  removeAI: () => call<AIStatus>('/api/ai', 'DELETE'),
  aiJob: (id: string) => call<AIJob | null>(`/api/projects/${id}/ai`),
  previewAI: (id: string) => call<AIPreview>(`/api/projects/${id}/ai/preview`, 'POST', {}),
  runAI: (id: string, digest: string) =>
    call<AIJob>(`/api/projects/${id}/ai/run`, 'POST', { digest }),
  requests: () => call<ActionRequestView[]>('/api/requests'),
  decide: (id: string, decision: 'approve' | 'reject', confirm?: string) =>
    call<{ id: string; status: string }>(`/api/requests/${id}/${decision}`, 'POST', { confirm }),
  audit: () => call<AuditView>('/api/audit'),
  applyFix: (id: string, ids: string[]) =>
    call<{ written: string[]; findingIds: string[] }>(`/api/projects/${id}/fix/apply`, 'POST', {
      ids,
    }),
};
