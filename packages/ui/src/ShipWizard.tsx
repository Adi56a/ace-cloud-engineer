import { useCallback, useEffect, useState } from 'react';
import { api, type DiagnoseResult, type ShipView, type ToolState } from './api';
import { Button } from './components';

const CARD = 'rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200';
const usd = (n: number) => `$${n.toFixed(2)}`;
const range = (r: { min: number; max: number }) =>
  r.min === r.max ? usd(r.min) : `${usd(r.min)}–${usd(r.max)}`;

const TOOLS = {
  aws: { name: 'AWS CLI', get: 'aws.amazon.com/cli', login: 'aws login' },
  gh: { name: 'GitHub CLI', get: 'cli.github.com', login: 'gh auth login' },
  tofu: { name: 'OpenTofu', get: 'opentofu.org/docs/intro/install', login: '' },
} as const;

/** Puts the app live in the user's own AWS account, one confirmed step at a time. */
export function ShipWizard({ id, score }: { id: string; score: number }) {
  const [view, setView] = useState<ShipView | null>(null);
  const [preview, setPreview] = useState<{ digest: string; output: string } | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [health, setHealth] = useState<DiagnoseResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const guard = useCallback(async (what: string, work: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, []);
  const load = useCallback(
    () => guard('Looking at your app…', async () => setView(await api.ship(id))),
    [guard, id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const errorBox = error && (
    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm whitespace-pre-wrap text-red-800">
      {error}
    </div>
  );
  if (!view) return errorBox || <div className={`${CARD} text-slate-500`}>{busy}</div>;

  const { plan, tools } = view;
  const ready = Object.values(tools).every((t) => t === 'ready');
  const blocked = plan.blockers.length > 0;

  return (
    <div className="space-y-3">
      {errorBox}
      {busy && <div className="rounded-xl bg-indigo-50 p-4 text-sm text-indigo-900">{busy}</div>}

      <Step n={1} title="See what it costs" done={!blocked}>
        <p>
          <b>{plan.appName}</b> will run in your own AWS account ({plan.region}). Estimated cost:{' '}
          <b>{range(plan.monthly)} per month</b>. Your AWS bill is the final word.
        </p>
        <table className="mt-3 w-full text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1 pr-3 font-medium">What</th>
              <th className="py-1 pr-3 font-medium">When it costs</th>
              <th className="py-1 text-right font-medium">Per month</th>
            </tr>
          </thead>
          <tbody>
            {plan.resources.map((r) => (
              <tr key={r.name} className="border-t border-slate-100 align-top" title={r.note}>
                <td className="py-1.5 pr-3">
                  {r.name} <span className="text-slate-500">({r.aws})</span>
                </td>
                <td className="py-1.5 pr-3">
                  {r.keepsRunning ? (
                    <b className="text-amber-700">All the time</b>
                  ) : (
                    'Only when used'
                  )}
                </td>
                <td className="py-1.5 text-right whitespace-nowrap">{range(r.monthlyUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {score < 60 && (
          <Note>
            The Launch Check score is {score}. Fix the critical issues before real users see the
            app.
          </Note>
        )}
        {[...plan.blockers, ...plan.warnings].map((w) => (
          <Note key={w}>{w}</Note>
        ))}
      </Step>

      <Step n={2} title="Get this computer ready" done={ready}>
        <ul className="space-y-1.5">
          {(Object.keys(TOOLS) as (keyof typeof TOOLS)[]).map((t) => (
            <ToolRow key={t} tool={TOOLS[t]} state={tools[t]} />
          ))}
        </ul>
        {!ready && (
          <div className="mt-3">
            <Button onClick={() => void load()} disabled={busy !== null}>
              Check again
            </Button>
          </div>
        )}
      </Step>

      <Step n={3} title="Add the deployment files" done={view.written}>
        <p>
          ACE adds the server setup and a GitHub workflow to your project. It never overwrites your
          files, and nothing is created in AWS yet.
        </p>
        {!view.repo && (
          <Note>
            This project has no GitHub repository yet. Create one and push your code first.
          </Note>
        )}
        {!view.written && (
          <div className="mt-3">
            <Button
              variant="primary"
              disabled={busy !== null || blocked || !view.repo}
              onClick={() =>
                void guard('Adding files…', async () => {
                  const r = await api.shipWrite(id, plan.planHash);
                  setResult(`Added: ${r.written.join(', ') || 'nothing new'}`);
                  setView(await api.ship(id));
                })
              }
            >
              Add files
            </Button>
          </div>
        )}
        {result && <p className="mt-2 font-mono text-xs break-all text-slate-500">{result}</p>}
      </Step>

      <Step n={4} title="Connect AWS and GitHub" done={view.connected}>
        <p>
          A one-time setup: a role GitHub may use, private storage and a place for app images. About
          $0 per month. You see every change before it happens.
        </p>
        <div className="mt-3">
          <Button
            disabled={busy !== null || !view.written || !ready}
            onClick={() =>
              void guard('Preparing the list of changes. This can take a minute…', async () =>
                setPreview(await api.shipConnect(id)),
              )
            }
          >
            Show the changes
          </Button>
        </div>
      </Step>

      <Step n={5} title="Go live" done={view.url !== null}>
        {view.url && (
          <p className="mb-2 rounded-lg bg-green-50 px-3 py-2 text-green-900">
            Your app is live at <b className="break-all select-all">{view.url}</b>
          </p>
        )}
        <p>
          Commit and push the new files to <code>main</code>. GitHub builds the app, puts it live,
          checks that it works and goes back to the last good version if it does not.
        </p>
        {plan.secrets.length > 0 && (
          <Note>
            First store these secrets in AWS Parameter Store; ACE never sees the values:{' '}
            {plan.secrets.join(', ')}
          </Note>
        )}
        <pre className="mt-2 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-200">
          {'git add .\ngit commit -m "Deploy with ACE"\ngit push'}
        </pre>
        {view.repo && (
          <p className="mt-2 text-xs text-slate-500">Watch it at github.com/{view.repo}/actions</p>
        )}
        {view.connected && !view.url && (
          <div className="mt-3">
            <Button onClick={() => void load()} disabled={busy !== null}>
              Is it live yet?
            </Button>
          </div>
        )}
      </Step>

      <Step n={6} title="Look for problems in the live app" done={false}>
        <p>ACE reads the last 24 hours of logs and explains failures. It changes nothing.</p>
        <div className="mt-3">
          <Button
            disabled={busy !== null || !view.connected}
            onClick={() =>
              void guard('Reading the logs…', async () => setHealth(await api.diagnose(id)))
            }
          >
            Check the live app
          </Button>
        </div>
        {health && (
          <div className="mt-3 space-y-2">
            {health.findings.length === 0 && (
              <p>
                {health.lines === null
                  ? 'There are no logs yet: the app has not run.'
                  : `No known problems in ${health.lines} log lines.`}
              </p>
            )}
            {health.findings.map((f) => (
              <div key={f.title} className="rounded-lg bg-slate-50 px-3 py-2">
                <b>{f.title}</b> <span className="text-slate-500">({f.count}×)</span>
                <div>{f.cause}</div>
                <div className="text-slate-600">Fix: {f.fix}</div>
              </div>
            ))}
          </div>
        )}
      </Step>

      <p className="px-1 text-xs text-slate-500">
        To remove the app from AWS, run <code>ace destroy</code> in the project folder. It lists
        what would be deleted and asks you to type the app name.
      </p>

      {preview && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
            <div className="border-b border-slate-200 p-4 font-semibold">
              Make these changes in your AWS account?
            </div>
            <pre className="flex-1 overflow-auto p-4 font-mono text-xs break-words whitespace-pre-wrap">
              {preview.output}
            </pre>
            <div className="flex justify-end gap-2 border-t border-slate-200 p-4">
              <Button onClick={() => setPreview(null)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => {
                  const { digest } = preview;
                  setPreview(null);
                  void guard('Setting up AWS and GitHub. Keep the app open…', async () => {
                    await api.shipConnect(id, digest);
                    setView(await api.ship(id));
                  });
                }}
              >
                Make the changes
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Step({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`${CARD} flex gap-4 text-sm`}>
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-green-600 text-white' : 'bg-slate-200 text-slate-700'}`}
      >
        {done ? '✓' : n}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="mb-1 text-base font-semibold">{title}</h3>
        {children}
      </div>
    </section>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{children}</p>;
}

function ToolRow({
  tool,
  state,
}: {
  tool: { name: string; get: string; login: string };
  state: ToolState;
}) {
  return (
    <li>
      <b>{tool.name}:</b>{' '}
      {state === 'ready' ? (
        <span className="text-green-700">ready</span>
      ) : state === 'missing' ? (
        <span>not installed. Get it at {tool.get}</span>
      ) : (
        <span>
          not signed in. Run <code className="rounded bg-slate-100 px-1">{tool.login}</code> in a
          terminal
        </span>
      )}
    </li>
  );
}
