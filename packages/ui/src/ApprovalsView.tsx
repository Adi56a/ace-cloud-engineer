import { useCallback, useEffect, useState } from 'react';
import { type ActionRequestView, type AuditView, api } from './api';
import { Button, timeAgo } from './components';

const RISK_STYLE: Record<number, string> = {
  1: 'bg-slate-100 text-slate-700',
  2: 'bg-amber-100 text-amber-800',
  3: 'bg-orange-100 text-orange-800',
  4: 'bg-red-100 text-red-800',
};

const WHO: Record<ActionRequestView['requestedBy'], string> = {
  human: 'You',
  agent: 'An AI assistant',
  ci: 'GitHub Actions',
};

/** Pending action requests (from AI assistants or CI) with one-click approve/reject, plus the audit log. */
export function ApprovalsView({ notify }: { notify: (msg: string) => void }) {
  const [requests, setRequests] = useState<ActionRequestView[] | null>(null);
  const [audit, setAudit] = useState<AuditView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    Promise.all([api.requests(), api.audit()])
      .then(([r, a]) => {
        setRequests(r);
        setAudit(a);
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const pending = requests?.filter((r) => r.status === 'pending' && !r.expired) ?? [];
  const decided = requests?.filter((r) => r.status !== 'pending' || r.expired) ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Approvals</h1>
        <p className="mt-1 text-sm text-slate-600">
          Nothing that changes your code or cloud runs without your approval. Each approval is
          signed with a key that never leaves this computer, works once, and expires.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      <section className="space-y-3">
        <h2 className="font-semibold">Waiting for you ({pending.length})</h2>
        {requests && pending.length === 0 && (
          <div className="rounded-2xl bg-white p-5 text-sm text-slate-500 shadow-sm ring-1 ring-slate-200">
            Nothing to approve.
          </div>
        )}
        {pending.map((r) => (
          <PendingCard
            key={r.id}
            r={r}
            onDone={(msg) => {
              notify(msg);
              load();
            }}
          />
        ))}
      </section>

      {decided.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Recent decisions</h2>
          <div className="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            {decided.slice(0, 20).map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span className="truncate">
                  <span className="font-mono text-xs text-slate-500">{r.type}</span> → {r.target}
                </span>
                <span className="shrink-0 text-xs text-slate-500">
                  {r.expired ? 'expired' : r.status}
                  {r.approvedBy ? ` by ${r.approvedBy}` : ''} · {timeAgo(r.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {audit && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Audit log</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${audit.intact ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}
            >
              {audit.intact
                ? `Intact · ${audit.total} entries`
                : `Tampered at entry ${audit.brokenAt}`}
            </span>
          </div>
          <div className="max-h-80 overflow-auto rounded-2xl bg-white font-mono text-xs shadow-sm ring-1 ring-slate-200">
            {audit.entries.length === 0 && <div className="p-4 text-slate-500">Empty.</div>}
            {audit.entries.map((e) => (
              <div key={e.seq} className="flex gap-3 border-b border-slate-100 px-4 py-1.5">
                <span className="w-10 shrink-0 text-right text-slate-400">{e.seq}</span>
                <span className="w-36 shrink-0 text-slate-500">
                  {e.at.replace('T', ' ').slice(0, 19)}
                </span>
                <span className="w-36 shrink-0 font-semibold">{e.event}</span>
                <span className="truncate text-slate-600">{JSON.stringify(e.data)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function PendingCard({ r, onDone }: { r: ActionRequestView; onDone: (msg: string) => void }) {
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const needsTyping = r.risk === 4;

  const decide = (decision: 'approve' | 'reject') => {
    setBusy(true);
    setErr(null);
    api
      .decide(r.id, decision, needsTyping ? confirm : undefined)
      .then(() =>
        onDone(decision === 'approve' ? `Approved: ${r.type} → ${r.target}` : 'Rejected.'),
      )
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  const params = Object.entries(r.params);
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${RISK_STYLE[r.risk]}`}>
          Risk {r.risk} · {r.riskLabel}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs">{r.environment}</span>
        <span className="text-xs text-slate-500">
          {WHO[r.requestedBy]} asked {timeAgo(r.createdAt)}
        </span>
      </div>
      <div className="mt-3 text-lg font-semibold">
        <span className="font-mono text-base">{r.type}</span> → {r.target}
      </div>
      {r.reason && <p className="mt-1 text-sm text-slate-600">{r.reason}</p>}
      {params.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {params.map(([k, v]) => (
            <span key={k} className="rounded bg-slate-50 px-2 py-1 font-mono ring-1 ring-slate-200">
              {k}={String(v)}
            </span>
          ))}
        </div>
      )}
      <div className="mt-2 font-mono text-[11px] text-slate-400">
        plan {r.planHash.slice(0, 16)}… · expires {new Date(r.expiresAt).toLocaleTimeString()}
      </div>
      {needsTyping && (
        <label className="mt-3 block text-sm">
          This is a high-risk action. Type{' '}
          <span className="font-mono font-semibold">{r.target}</span> to approve:
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
          />
        </label>
      )}
      {err && <div className="mt-2 text-sm text-red-700">{err}</div>}
      <div className="mt-4 flex gap-2">
        <Button
          variant="primary"
          disabled={busy || (needsTyping && confirm !== r.target)}
          onClick={() => decide('approve')}
        >
          Approve
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => decide('reject')}>
          Reject
        </Button>
      </div>
    </div>
  );
}
