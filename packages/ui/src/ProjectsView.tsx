import { useEffect, useState } from 'react';
import { api, type Project } from './api';
import { Button, ScoreBadge, timeAgo } from './components';
import { isDesktop, onFolderDrop, pickFolder } from './desktop';

export function ProjectsView({
  onOpen,
  notify,
}: {
  onOpen: (id: string) => void;
  notify: (msg: string) => void;
}) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [path, setPath] = useState('');
  const [dragging, setDragging] = useState(false);

  const refresh = async () => setProjects(await api.projects());

  const add = async (p: string) => {
    try {
      const project = await api.addProject(p);
      await refresh();
      onOpen(project.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: subscribe once
  useEffect(() => {
    void refresh();
    let unlisten: (() => void) | undefined;
    void onFolderDrop((paths) => {
      setDragging(false);
      if (paths[0]) void add(paths[0]);
    }).then((u) => {
      unlisten = u;
    });
    return () => unlisten?.();
  }, []);

  const browse = async () => {
    const folder = await pickFolder();
    if (folder) await add(folder);
  };

  return (
    <div>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Your projects</h1>
          <p className="text-sm text-slate-500">
            Check any app before you launch it. Everything runs on this computer.
          </p>
        </div>
        {isDesktop && (
          <Button variant="primary" onClick={() => void browse()}>
            + Add project
          </Button>
        )}
      </div>

      {isDesktop ? (
        <button
          type="button"
          onClick={() => void browse()}
          onDragEnter={() => setDragging(true)}
          onDragLeave={() => setDragging(false)}
          className={`mb-6 flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
            dragging
              ? 'border-indigo-500 bg-indigo-50'
              : 'border-slate-300 bg-white hover:border-indigo-400'
          }`}
        >
          <div className="text-lg font-semibold">Drop a project folder here</div>
          <div className="text-sm text-slate-500">
            or click to choose one. ACE never uploads your code.
          </div>
        </button>
      ) : (
        <form
          className="mb-6 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (path.trim()) void add(path.trim());
          }}
        >
          <input
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="Paste the full path of a project folder, e.g. C:\code\my-app"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Add project
          </button>
        </form>
      )}

      {projects === null && <div className="text-slate-500">Loading…</div>}
      {projects?.length === 0 && (
        <div className="rounded-2xl bg-white p-8 text-center text-slate-500 shadow-sm ring-1 ring-slate-200">
          No projects yet. Add your first app above.
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {projects?.map((p) => (
          <div
            key={p.id}
            className="flex flex-col rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-semibold">{p.name}</div>
                <div className="truncate font-mono text-xs text-slate-500" title={p.path}>
                  {p.path}
                </div>
              </div>
              <ScoreBadge score={p.lastScore} />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Last checked {timeAgo(p.lastCheckedAt)}
            </div>
            <div className="mt-4 flex gap-2">
              <Button variant="primary" onClick={() => onOpen(p.id)}>
                {p.lastCheckedAt ? 'Open' : 'Check now'}
              </Button>
              <Button
                variant="danger"
                onClick={() =>
                  void api
                    .removeProject(p.id)
                    .then(refresh)
                    .then(() => notify(`Removed ${p.name} from ACE (your files were not touched).`))
                }
              >
                Remove
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
