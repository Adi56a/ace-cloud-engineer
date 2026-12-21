import type { Finding, Severity } from '@ace/schemas';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type FixPreview, type ReportResponse, type RuleInfo } from './api';

const SEV_STYLE: Record<Severity, string> = {
  critical: 'bg-red-600 text-white',
  high: 'bg-fuchsia-600 text-white',
  medium: 'bg-amber-500 text-white',
  low: 'bg-cyan-600 text-white',
  info: 'bg-slate-400 text-white',
};

function verdict(score: number): string {
  if (score >= 90) return 'Ready to launch';
  if (score >= 75) return 'Nearly ready';
  if (score >= 60) return 'Needs work before launch';
  return 'Not ready: fix the critical issues first';
}

function scoreColor(score: number): string {
  return score >= 80 ? '#16a34a' : score >= 60 ? '#d97706' : '#dc2626';
}

export function App() {
  const [data, setData] = useState<ReportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<{ ids: string[]; result: FixPreview } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.report());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!api.hasToken()) {
      setError('This page must be opened from the link printed by "ace ui".');
      setLoading(false);
      return;
    }
    void load();
  }, [load]);

  const openPreview = async (ids: string[]) => {
    try {
      setPreview({ ids, result: await api.previewFix(ids) });
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    }
  };

  const apply = async () => {
    if (!preview) return;
    try {
      const r = await api.applyFix(preview.ids);
      setPreview(null);
      setToast(`Fixed ${r.findingIds.length} issue(s). Updated: ${r.written.join(', ')}`);
      await load();
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    }
  };

  const rules = useMemo(() => new Map((data?.rules ?? []).map((r) => [r.id, r])), [data]);
  const groups = useMemo(() => {
    const m = new Map<string, Finding[]>();
    for (const f of data?.report.findings ?? []) m.set(f.ruleId, [...(m.get(f.ruleId) ?? []), f]);
    return [...m.entries()];
  }, [data]);
  const fixableIds = (data?.report.findings ?? [])
    .filter((f) => f.fixAvailable && f.id)
    .map((f) => f.id as string);

  return (
    <div className="mx-auto max-w-5xl px-5 py-8">
      <header className="mb-6 flex items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
            AI Cloud Engineer
          </div>
          <h1 className="text-2xl font-bold">Launch Check</h1>
          {data && <div className="mt-1 truncate text-sm text-slate-500">{data.report.root}</div>}
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium shadow-sm hover:bg-slate-100 disabled:opacity-50"
        >
          {loading ? 'Scanning…' : 'Scan again'}
        </button>
      </header>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div>
      )}
      {!data && loading && (
        <div className="rounded-xl bg-white p-10 text-center text-slate-500 shadow-sm">
          Scanning your project…
        </div>
      )}

      {data && (
        <>
          <section className="grid gap-4 md:grid-cols-[260px_1fr]">
            <div className="flex flex-col items-center rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <ScoreGauge score={data.report.score} />
              <div className="mt-3 text-center font-semibold">{verdict(data.report.score)}</div>
              <div className="mt-1 text-xs text-slate-500">
                {data.report.filesScanned} files · {data.report.durationMs} ms · runs 100% locally
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {data.report.pillars.map((p) => (
                <div
                  key={p.pillar}
                  className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
                >
                  <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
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

          <section className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {data.report.findings.length === 0
                  ? 'No issues found'
                  : `${data.report.findings.length} issue(s) found`}
              </h2>
              {fixableIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => void openPreview(fixableIds)}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                >
                  Fix {fixableIds.length} automatically
                </button>
              )}
            </div>
            <div className="space-y-3">
              {groups.map(([ruleId, findings]) => (
                <RuleCard
                  key={ruleId}
                  rule={rules.get(ruleId)}
                  findings={findings}
                  onFix={(ids) => void openPreview(ids)}
                />
              ))}
            </div>
          </section>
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
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void apply()}
                disabled={preview.result.findingIds.length === 0}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Apply changes
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <button
          type="button"
          onClick={() => setToast(null)}
          className="fixed bottom-5 right-5 max-w-md rounded-xl bg-slate-900 px-4 py-3 text-left text-sm text-white shadow-lg"
        >
          {toast}
        </button>
      )}
    </div>
  );
}

function ScoreGauge({ score }: { score: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg
      width="150"
      height="150"
      viewBox="0 0 120 120"
      role="img"
      aria-label={`Score ${score} out of 100`}
    >
      <circle cx="60" cy="60" r={r} fill="none" stroke="#e2e8f0" strokeWidth="10" />
      <circle
        cx="60"
        cy="60"
        r={r}
        fill="none"
        stroke={scoreColor(score)}
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={`${(score / 100) * c} ${c}`}
        transform="rotate(-90 60 60)"
      />
      <text x="60" y="66" textAnchor="middle" fontSize="28" fontWeight="800" fill="#0f172a">
        {score}
      </text>
      <text x="60" y="84" textAnchor="middle" fontSize="9" fill="#64748b">
        out of 100
      </text>
    </svg>
  );
}

function RuleCard({
  rule,
  findings,
  onFix,
}: {
  rule: RuleInfo | undefined;
  findings: Finding[];
  onFix: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = findings[0];
  if (!first) return null;
  const fixable = findings.filter((f) => f.fixAvailable && f.id).map((f) => f.id as string);
  return (
    <div className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-start gap-3 p-4 text-left"
      >
        <span
          className={`mt-0.5 rounded-md px-2 py-0.5 text-xs font-bold uppercase ${SEV_STYLE[first.severity]}`}
        >
          {first.severity}
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{first.title ?? first.ruleId}</div>
          <div className="text-xs text-slate-500">
            {first.ruleId} · {first.pillar} · {findings.length} occurrence(s)
          </div>
        </div>
        <span className="text-slate-400">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-100 px-4 pb-4 pt-3 text-sm">
          {rule && (
            <>
              <p>
                <span className="font-semibold">Why it matters: </span>
                {rule.why}
              </p>
              <p>
                <span className="font-semibold">How to fix: </span>
                {rule.howToFix}
              </p>
            </>
          )}
          <ul className="space-y-1">
            {findings.map((f) => (
              <li key={f.id ?? f.message} className="rounded-lg bg-slate-50 px-3 py-2">
                <div>{f.message}</div>
                {(f.file || f.evidence) && (
                  <div className="mt-0.5 font-mono text-xs text-slate-500">
                    {f.file}
                    {f.line ? `:${f.line}` : ''}
                    {f.evidence && f.ruleId === 'ACE-SEC-001' ? ` · ${f.evidence}` : ''}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {fixable.length > 0 ? (
            <button
              type="button"
              onClick={() => onFix(fixable)}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Preview fix
            </button>
          ) : (
            <div className="text-xs text-slate-500">
              This one needs a manual change; follow "How to fix".
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DiffView({ diff }: { diff: string }) {
  const lines = diff.split('\n').filter((l) => !l.startsWith('===') && !l.startsWith('Index:'));
  return (
    <pre className="flex-1 overflow-auto bg-slate-950 p-4 font-mono text-xs leading-5">
      {lines.map((l, i) => {
        const color =
          l.startsWith('+++') || l.startsWith('---')
            ? 'text-slate-400'
            : l.startsWith('+')
              ? 'text-green-400'
              : l.startsWith('-')
                ? 'text-red-400'
                : l.startsWith('@@')
                  ? 'text-cyan-400'
                  : 'text-slate-300';
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: static diff lines
          <div key={i} className={color}>
            {l || ' '}
          </div>
        );
      })}
    </pre>
  );
}
