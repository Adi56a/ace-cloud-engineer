import type { Info } from './api';

export function SettingsView({ info }: { info: Info | null }) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Settings</h1>
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold">Privacy</h2>
        <p className="mt-1 text-sm text-slate-600">
          ACE runs entirely on this computer. Your code, secrets and scan results are never
          uploaded. The project list and score history are stored locally in:
        </p>
        <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs break-all">
          {info?.dataDir ?? '…'}
        </div>
      </section>
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold">AI explanations</h2>
        <p className="mt-1 text-sm text-slate-600">
          Coming in a later version: optional AI explanations using your own AI tool, your own API
          key, or a free local model (Ollama). Today, every issue already includes a built-in
          plain-language explanation.
        </p>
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
