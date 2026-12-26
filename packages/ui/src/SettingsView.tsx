import { AISettings } from './AISettings';
import type { Info } from './api';

export function SettingsView({
  info,
  notify,
}: {
  info: Info | null;
  notify: (msg: string) => void;
}) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Settings</h1>
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold">Privacy</h2>
        <p className="mt-1 text-sm text-slate-600">
          ACE runs on this computer. Your code and scan results are not uploaded. If you choose an
          online AI below, ACE shows what would be sent and asks first. The package check (off by
          default) sends package names and versions to osv.dev. The desktop app asks GitHub for new
          versions when it starts. The project list and score history are stored in:
        </p>
        <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs break-all">
          {info?.dataDir ?? '…'}
        </div>
      </section>
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold">AI review</h2>
        <AISettings notify={notify} />
      </section>
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold">About</h2>
        <p className="mt-1 text-sm text-slate-600">
          ACE {info?.version ?? ''} ({info?.mode === 'desktop' ? 'desktop app' : 'browser'}) · open
          source under Apache-2.0
        </p>
      </section>
    </div>
  );
}
