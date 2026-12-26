import type { CheckReport, Finding } from '@ace/schemas';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AIReviewView } from './AIReviewView';
import { api, type FixPreview, type HistoryEntry, type Project, type RuleInfo } from './api';
import {
  Button,
  DiffView,
  HistoryChart,
  RuleCard,
  ScoreGauge,
  scoreColor,
  verdict,
} from './components';
import { ShipWizard } from './ShipWizard';

export function ProjectView({
  id,
  rules,
  onBack,
  onSettings,
  notify,
}: {
  id: string;
  rules: Map<string, RuleInfo>;
  onBack: (() => void) | null;
  onSettings: () => void;
  notify: (msg: string) => void;
}) {
  const [project, setProject] = useState<Project | null>(null);
  const [report, setReport] = useState<CheckReport | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ ids: string[]; result: FixPreview } | null>(null);
  const [tab, setTab] = useState<'issues' | 'ai' | 'ship' | 'history'>('issues');

  // Remembered on this computer so the score does not jump between scans.
  const [online, setOnline] = useState(() => localStorage.getItem('ace-online') === '1');
  const toggleOnline = (on: boolean) => {
    localStorage.setItem('ace-online', on ? '1' : '0');
    setOnline(on);
  };

  const scan = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await api.report(id, online);
      setProject(r.project);
      setReport(r.report);
      setHistory(await api.history(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [id, online]);

  useEffect(() => {
    void scan();
  }, [scan]);

  const openPreview = async (ids: string[]) => {
    try {
      setPreview({ ids, result: await api.previewFix(id, ids) });
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    }
  };

  const apply = async () => {
    if (!preview) return;
    try {
      const r = await api.applyFix(id, preview.ids);
      setPreview(null);
      notify(`Fixed ${r.findingIds.length} issue(s). Updated: ${r.written.join(', ')}`);
      await scan();
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    }
  };

  const groups = useMemo(() => {
    const m = new Map<string, Finding[]>();
    for (const f of report?.findings ?? []) m.set(f.ruleId, [...(m.get(f.ruleId) ?? []), f]);
    return [...m.entries()];
  }, [report]);
  const fixableIds = (report?.findings ?? [])
    .filter((f) => f.fixAvailable && f.id)
    .map((f) => f.id as string);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mb-1 text-sm text-indigo-600 hover:underline"
            >
              ← All projects
            </button>
          )}
          <h1 className="truncate text-2xl font-bold">{project?.name ?? 'Launch Check'}</h1>
          {project && (
            <div className="truncate font-mono text-xs text-slate-500">{project.path}</div>
          )}
        </div>
        <Button onClick={() => void scan()} disabled={loading}>
          {loading ? 'Scanning…' : 'Scan again'}
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div>
      )}
      {!report && loading && (
        <div className="rounded-xl bg-white p-10 text-center text-slate-500 shadow-sm">
          Scanning your project…
        </div>
      )}

      {report && (
        <>
          <section className="grid gap-4 md:grid-cols-[260px_1fr]">
            <div className="flex flex-col items-center rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <ScoreGauge score={report.score} />
              <div className="mt-3 text-center font-semibold">{verdict(report.score)}</div>
              <div className="mt-1 text-xs text-slate-500">
                {report.filesScanned} files · {report.durationMs} ms · runs 100% locally
              </div>
              <label className="mt-3 flex items-start gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={online}
                  disabled={loading}
                  onChange={(e) => toggleOnline(e.target.checked)}
                />
                <span>
                  Also check packages for known security holes. Sends only package names and
                  versions to osv.dev, never your code.
                </span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {report.pillars.map((p) => (
                <div
                  key={p.pillar}
                  className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
                >
                  <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                    {p.pillar}
                  </div>
                  <div className="mt-2 text-3xl font-bold" style={{ color: scoreColor(p.score) }}>
                    {p.score}
                  </div>
                  <div className="text-xs text-slate-500">
                    {p.findings === 0 ? 'No issues' : `${p.findings} issue(s)`}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {report.notes?.map((n) => (
            <div
              key={n}
              className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
            >
              {n}
            </div>
          ))}

          <div className="mt-8 mb-3 flex items-center justify-between gap-2">
            <div className="flex gap-1 rounded-lg bg-slate-200 p-1 text-sm">
              {(['issues', 'ai', 'ship', 'history'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`rounded-md px-3 py-1 font-medium ${tab === t ? 'bg-white shadow-sm' : 'text-slate-600'}`}
                >
                  {t === 'issues'
                    ? `Issues (${report.findings.length})`
                    : t === 'ai'
                      ? 'AI review'
                      : t === 'ship'
                        ? 'Go live'
                        : 'History'}
                </button>
              ))}
            </div>
            {tab === 'issues' && fixableIds.length > 0 && (
              <Button variant="primary" onClick={() => void openPreview(fixableIds)}>
                Fix {fixableIds.length} automatically
              </Button>
            )}
          </div>

          {tab === 'ai' ? (
            <AIReviewView id={id} onSettings={onSettings} />
          ) : tab === 'ship' ? (
            <ShipWizard id={id} score={report.score} />
          ) : tab === 'issues' ? (
            <div className="space-y-3">
              {groups.length === 0 && (
                <div className="rounded-2xl bg-white p-6 text-center text-green-700 shadow-sm ring-1 ring-slate-200">
                  No issues found by the current rules. Nice work.
                </div>
              )}
              {groups.map(([ruleId, findings]) => (
                <RuleCard
                  key={ruleId}
                  rule={rules.get(ruleId)}
                  findings={findings}
                  onFix={(ids) => void openPreview(ids)}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <HistoryChart entries={history} />
              <ul className="mt-4 divide-y divide-slate-100 text-sm">
                {[...history]
                  .reverse()
                  .slice(0, 20)
                  .map((h) => (
                    <li key={h.at} className="flex justify-between py-2">
                      <span className="text-slate-600">{new Date(h.at).toLocaleString()}</span>
                      <span className="font-semibold" style={{ color: scoreColor(h.score) }}>
                        {h.score}/100
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </>
      )}

      {preview && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
            <div className="border-b border-slate-200 p-4">
              <h3 className="font-semibold">Review changes before applying</h3>
              <p className="text-sm text-slate-500">
                {preview.result.findingIds.length} issue(s) · files:{' '}
                {preview.result.files.join(', ') || 'none'}
              </p>
            </div>
            <DiffView diff={preview.result.diff} />
            <div className="flex justify-end gap-2 border-t border-slate-200 p-4">
              <Button onClick={() => setPreview(null)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => void apply()}
                disabled={preview.result.findingIds.length === 0}
              >
                Apply changes
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
