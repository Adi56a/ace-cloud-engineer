import type { CheckReport, FixKind, Pillar, Severity } from '@ace/schemas';

export interface RuleInfo {
  id: string;
  title: string;
  why: string;
  howToFix: string;
  fix: FixKind;
  severity: Severity;
  pillar: Pillar;
}

export interface ReportResponse {
  report: CheckReport;
  rules: RuleInfo[];
  version: string;
}

export interface FixPreview {
  diff: string;
  findingIds: string[];
  files: string[];
}

/** The one-time token is passed in the URL hash and kept in memory only. */
const token = (() => {
  const m = /token=([a-f0-9]+)/.exec(window.location.hash);
  if (m) window.history.replaceState(null, '', window.location.pathname);
  return m?.[1] ?? '';
})();

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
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
  hasToken: () => token !== '',
  report: () => call<ReportResponse>('/api/report'),
  previewFix: (ids: string[]) => call<FixPreview>('/api/fix/preview', { ids }),
  applyFix: (ids: string[]) =>
    call<{ written: string[]; findingIds: string[] }>('/api/fix/apply', { ids }),
};
