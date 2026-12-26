import { useEffect, useMemo, useState } from 'react';
import { ApprovalsView } from './ApprovalsView';
import { api, type Info, type RuleInfo } from './api';
import { type AppUpdate, findUpdate, isDesktop, notifySystem } from './desktop';
import { ProjectsView } from './ProjectsView';
import { ProjectView } from './ProjectView';
import { SettingsView } from './SettingsView';

type View =
  | { name: 'projects' }
  | { name: 'project'; id: string }
  | { name: 'approvals' }
  | { name: 'settings' };

export function App() {
  const [view, setView] = useState<View>(() => {
    const initial = api.initialProject();
    return initial ? { name: 'project', id: initial } : { name: 'projects' };
  });
  const [info, setInfo] = useState<Info | null>(null);
  const [rules, setRules] = useState<RuleInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!api.canConnect()) {
      setError('Open this page from the link printed by "ace ui", or use the ACE desktop app.');
      return;
    }
    Promise.all([api.info(), api.rules()])
      .then(([i, r]) => {
        setInfo(i);
        setRules(r);
      })
      .catch((e: unknown) =>
        setError(`Could not reach the ACE engine: ${e instanceof Error ? e.message : String(e)}`),
      );
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const [update, setUpdate] = useState<AppUpdate | null>(null);
  const connected = info !== null;
  useEffect(() => {
    if (!isDesktop || !connected) return;
    // No internet or no release yet: the app works the same without an update.
    findUpdate().then(setUpdate, (e: unknown) => console.warn('Update check failed', e));
    let known: Set<string> | null = null;
    const look = async () => {
      const pending = (await api.requests()).filter((r) => r.status === 'pending' && !r.expired);
      for (const r of pending)
        if (known && !known.has(r.id))
          await notifySystem('ACE needs your approval', `${r.type}: ${r.target}`);
      known = new Set(pending.map((r) => r.id));
    };
    const run = () => void look().catch((e: unknown) => console.warn('Approval check failed', e));
    run();
    const t = setInterval(run, 30_000);
    return () => clearInterval(t);
  }, [connected]);

  const ruleMap = useMemo(() => new Map(rules.map((r) => [r.id, r])), [rules]);

  return (
    <div className="min-h-screen">
      <nav className="sticky top-0 z-[5] border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <button
            type="button"
            onClick={() => setView({ name: 'projects' })}
            className="flex items-center gap-2"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-black text-white">
              A
            </span>
            <span className="font-bold">ACE</span>
            <span className="hidden text-sm text-slate-500 sm:inline">AI Cloud Engineer</span>
          </button>
          <div className="flex gap-1 text-sm">
            <NavButton
              active={view.name === 'projects' || view.name === 'project'}
              onClick={() => setView({ name: 'projects' })}
            >
              Projects
            </NavButton>
            <NavButton
              active={view.name === 'approvals'}
              onClick={() => setView({ name: 'approvals' })}
            >
              Approvals
            </NavButton>
            <NavButton
              active={view.name === 'settings'}
              onClick={() => setView({ name: 'settings' })}
            >
              Settings
            </NavButton>
          </div>
        </div>
      </nav>

      {update && (
        <div className="bg-indigo-600 px-5 py-2 text-center text-sm text-white">
          ACE {update.version} is available.{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              setToast('Downloading the update. ACE restarts when it is ready.');
              setUpdate(null);
              update.install().catch((e: unknown) => setToast(`The update failed: ${String(e)}`));
            }}
          >
            Install and restart
          </button>
        </div>
      )}

      <main className="mx-auto max-w-5xl px-5 py-8">
        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div>
        ) : view.name === 'projects' ? (
          <ProjectsView onOpen={(id) => setView({ name: 'project', id })} notify={setToast} />
        ) : view.name === 'project' ? (
          <ProjectView
            key={view.id}
            id={view.id}
            rules={ruleMap}
            onBack={() => setView({ name: 'projects' })}
            onSettings={() => setView({ name: 'settings' })}
            notify={setToast}
          />
        ) : view.name === 'approvals' ? (
          <ApprovalsView notify={setToast} />
        ) : (
          <SettingsView info={info} notify={setToast} />
        )}
      </main>

      {toast && (
        <button
          type="button"
          onClick={() => setToast(null)}
          className="fixed right-5 bottom-5 z-20 max-w-md rounded-xl break-words bg-slate-900 px-4 py-3 text-left text-sm text-white shadow-lg"
        >
          {toast}
        </button>
      )}
    </div>
  );
}

function NavButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md px-3 py-1.5 font-medium ${active ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:text-slate-900'}`}
    >
      {children}
    </button>
  );
}
