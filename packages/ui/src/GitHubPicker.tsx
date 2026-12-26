import { useEffect, useState } from 'react';
import { api, type GitHubStatus, type Project } from './api';
import { Button, timeAgo } from './components';

/** Lists the user's repositories and downloads the chosen one. */
export function GitHubPicker({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (p: Project) => void;
}) {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setStatus(null);
    setError(null);
    api.github().then(setStatus, (e: Error) => setError(e.message));
  };
  useEffect(load, []);

  const pick = async (repo: string) => {
    setBusy(repo);
    setError(null);
    try {
      onImported(await api.importRepo(repo));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  const shown = status?.repos.filter((r) => r.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 p-4">
          <h3 className="font-semibold">Choose a GitHub repository</h3>
          <Button onClick={onClose}>Close</Button>
        </div>
        <div className="flex-1 overflow-auto p-4 text-sm">
          {error && <p className="mb-3 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
          {!status && !error && <p className="text-slate-500">Loading your repositories…</p>}
          {status && status.state !== 'ready' && (
            <div className="space-y-3">
              <p>
                {status.state === 'missing'
                  ? 'ACE uses the free GitHub CLI for the sign-in. Install it from cli.github.com, then run this in a terminal:'
                  : 'You are not signed in to GitHub. Run this in a terminal and follow the steps in your browser:'}
              </p>
              <pre className="rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-200">
                gh auth login
              </pre>
              <p className="text-slate-500">
                The GitHub CLI keeps your login in the system's password store. ACE never sees it.
              </p>
              <Button variant="primary" onClick={load}>
                Check again
              </Button>
            </div>
          )}
          {status?.state === 'ready' && (
            <>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                aria-label="Search repositories"
                className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
              {shown?.length === 0 && <p className="text-slate-500">No repositories found.</p>}
              <ul className="divide-y divide-slate-100">
                {shown?.map((r) => (
                  <li key={r.name} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {r.name}{' '}
                        {r.private && (
                          <span className="rounded bg-slate-100 px-1.5 text-xs">private</span>
                        )}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {r.description || `Updated ${timeAgo(r.updatedAt)}`}
                      </div>
                    </div>
                    <Button onClick={() => void pick(r.name)} disabled={busy !== null}>
                      {busy === r.name ? 'Downloading…' : 'Check'}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
