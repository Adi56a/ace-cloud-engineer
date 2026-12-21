import type { Finding, Severity } from '@ace/schemas';
import { useState } from 'react';
import type { HistoryEntry, RuleInfo } from './api';

export const SEV_STYLE: Record<Severity, string> = {
  critical: 'bg-red-600 text-white',
  high: 'bg-fuchsia-600 text-white',
  medium: 'bg-amber-500 text-white',
  low: 'bg-cyan-600 text-white',
  info: 'bg-slate-400 text-white',
};

export function verdict(score: number): string {
  if (score >= 90) return 'Ready to launch';
  if (score >= 75) return 'Nearly ready';
  if (score >= 60) return 'Needs work before launch';
  return 'Not ready: fix the critical issues first';
}

export function scoreColor(score: number): string {
  return score >= 80 ? '#16a34a' : score >= 60 ? '#d97706' : '#dc2626';
}

export function timeAgo(iso?: string): string {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export function ScoreGauge({ score, size = 150 }: { score: number; size?: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg
      width={size}
      height={size}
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

export function ScoreBadge({ score }: { score?: number | undefined }) {
  if (score === undefined)
    return (
      <span className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-500">
        Not checked
      </span>
    );
  return (
    <span
      className="rounded-full px-3 py-1 text-sm font-bold text-white"
      style={{ backgroundColor: scoreColor(score) }}
    >
      {score}/100
    </span>
  );
}

/** Score history as a small line chart. */
export function HistoryChart({ entries }: { entries: HistoryEntry[] }) {
  if (entries.length < 2) {
    return (
      <div className="text-sm text-slate-500">
        Scan again after making changes to see your progress here.
      </div>
    );
  }
  const w = 600;
  const h = 120;
  const pts = entries.map(
    (e, i) =>
      [(i / (entries.length - 1)) * (w - 20) + 10, h - 10 - (e.score / 100) * (h - 20)] as const,
  );
  const first = entries[0];
  const last = entries[entries.length - 1];
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-32 w-full" role="img" aria-label="Score history">
        <line
          x1="10"
          x2={w - 10}
          y1={h - 10 - 0.6 * (h - 20)}
          y2={h - 10 - 0.6 * (h - 20)}
          stroke="#fde68a"
          strokeDasharray="4 4"
        />
        <polyline
          points={pts.map((p) => p.join(',')).join(' ')}
          fill="none"
          stroke="#4f46e5"
          strokeWidth="2.5"
        />
        {pts.map(([x, y], i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static chart points
          <circle key={i} cx={x} cy={y} r="3.5" fill="#4f46e5" />
        ))}
      </svg>
      {first && last && (
        <div className="text-sm text-slate-600">
          {first.score} → <b>{last.score}</b> over {entries.length} scans
        </div>
      )}
    </div>
  );
}

export function RuleCard({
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
            {fixable.length > 0 && (
              <span className="ml-2 font-semibold text-indigo-600">Auto-fix available</span>
            )}
          </div>
        </div>
        <span className="text-slate-400">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-100 px-4 pt-3 pb-4 text-sm">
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

export function DiffView({ diff }: { diff: string }) {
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

export function Button({
  children,
  onClick,
  variant = 'secondary',
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}) {
  const style =
    variant === 'primary'
      ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
      : variant === 'danger'
        ? 'border border-red-200 bg-white text-red-700 hover:bg-red-50'
        : 'border border-slate-300 bg-white hover:bg-slate-100 shadow-sm';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 ${style}`}
    >
      {children}
    </button>
  );
}
