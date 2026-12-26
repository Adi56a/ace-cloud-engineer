import { useCallback, useEffect, useState } from 'react';
import { type AIJob, type AIPreview, api } from './api';
import { Button, SEV_STYLE } from './components';
import { notifySystem } from './desktop';

const CARD = 'rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200';
const usd = (n: number) => (n > 0 && n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`);

export function AIReviewView({ id, onSettings }: { id: string; onSettings: () => void }) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [job, setJob] = useState<AIJob | null>(null);
  const [preview, setPreview] = useState<AIPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const guard = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void guard(async () => {
      setReady((await api.ai()).config !== null);
      setJob(await api.aiJob(id));
    });
  }, [id, guard]);

  const running = job?.state === 'running';
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      api
        .aiJob(id)
        .then((j) => {
          setJob(j);
          if (j && j.state !== 'running' && document.hidden)
            void notifySystem('AI review finished', 'Open ACE to see the result.');
        })
        .catch(() => {});
    }, 1500);
    return () => clearInterval(t);
  }, [running, id]);

  const start = (p: AIPreview) =>
    guard(async () => {
      setPreview(null);
      setJob(await api.runAI(id, p.digest));
    });
  const check = () =>
    guard(async () => {
      const p = await api.previewAI(id);
      // Local AI sends nothing anywhere, so there is nothing to confirm.
      if (p.local) await start(p);
      else setPreview(p);
    });

  if (ready === false)
    return (
      <div className={CARD}>
        <h3 className="font-semibold">Let AI look deeper</h3>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          The Issues tab uses fixed rules. An AI can also understand what your code does and find
          problems like “any user can open another user’s notes”. It is optional: use a free AI on
          this computer, or your own online account.
        </p>
        <Button variant="primary" onClick={onSettings}>
          Choose an AI
        </Button>
      </div>
    );

  const review = job?.review;
  return (
    <div className="space-y-3">
      <div className={`${CARD} flex items-center justify-between gap-4`}>
        <p className="text-sm text-slate-600">
          {running
            ? `AI is reading your code (part ${Math.min(job.done + 1, job.total)} of ${job.total}). This can take several minutes.`
            : 'AI looks for problems the fixed rules cannot see. It can be wrong, so check each one. Nothing is changed and your score is not affected.'}
        </p>
        <Button
          variant="primary"
          onClick={() => void check()}
          disabled={busy || running || ready === null}
        >
          {running ? 'Reviewing…' : review ? 'Review again' : 'Start AI review'}
        </Button>
      </div>

      {(error ?? job?.error) && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error ?? job?.error}
        </div>
      )}

      {review && (
        <>
          {review.findings.length === 0 && (
            <div className={`${CARD} text-center text-slate-600`}>
              The AI found nothing to report. That is not a guarantee.
            </div>
          )}
          {review.findings.map((f) => (
            <article key={`${f.file}:${f.line}`} className={`${CARD} space-y-2 text-sm`}>
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 rounded-md px-2 py-0.5 text-xs font-bold uppercase ${SEV_STYLE[f.severity]}`}
                >
                  {f.severity}
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold">{f.title}</h3>
                  <div className="text-xs text-slate-500">
                    {f.pillar} · AI confidence: {f.confidence}
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600">
                <div className="text-slate-500">
                  {f.file}:{f.line}
                </div>
                {f.quote}
              </div>
              <p>
                <span className="font-semibold">Problem: </span>
                {f.problem}
              </p>
              <p>
                <span className="font-semibold">How to fix: </span>
                {f.fix}
              </p>
            </article>
          ))}
          <p className="px-1 text-xs text-slate-500">
            {review.model} · {review.filesReviewed} files · {new Date(review.at).toLocaleString()}
            {review.cost !== null &&
              ` · cost ${review.cost === 0 ? '$0 (local)' : usd(review.cost)}`}
            {review.discarded > 0 &&
              ` · ${review.discarded} answer(s) dropped because the quoted code does not exist`}
            {review.filesSkipped.length > 0 &&
              ` · too large, not reviewed: ${review.filesSkipped.join(', ')}`}
          </p>
        </>
      )}

      {preview && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl bg-white shadow-xl">
            <div className="border-b border-slate-200 p-4">
              <h3 className="font-semibold">Send this code to {preview.host}?</h3>
              <p className="mt-1 text-sm text-slate-600">
                {preview.files.length} files go to {preview.model}. {preview.redactions} secret
                value(s) were removed. .env files are never sent.
              </p>
              <p className="mt-1 text-sm font-semibold">
                {preview.cost
                  ? `Cost: about ${usd(preview.cost.typical)}, at most ${usd(preview.cost.max)}, charged by the AI provider.`
                  : 'Cost: set by your AI provider. ACE does not know its price.'}
              </p>
            </div>
            <ul className="flex-1 overflow-auto p-4 font-mono text-xs leading-5 text-slate-600">
              {preview.files.map((f) => (
                <li key={f}>{f}</li>
              ))}
              {preview.skipped.map((f) => (
                <li key={f} className="text-slate-400">
                  {f} (too large, not sent)
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2 border-t border-slate-200 p-4">
              <Button onClick={() => setPreview(null)}>Cancel</Button>
              <Button variant="primary" onClick={() => void start(preview)}>
                Send and review
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
