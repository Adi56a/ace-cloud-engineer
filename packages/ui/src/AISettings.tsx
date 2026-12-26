import { useEffect, useState } from 'react';
import { type AIProviderId, type AIStatus, api } from './api';
import { Button } from './components';

const OPTIONS: { id: AIProviderId; title: string; text: string }[] = [
  {
    id: 'ollama',
    title: 'On this computer (free)',
    text: 'Uses Ollama. Your code stays here. Small free models miss a lot and are often wrong: treat results as hints.',
  },
  {
    id: 'claude',
    title: 'Claude (paid per use)',
    text: 'Larger online models. Needs your own Claude API key. You see the cost before each review.',
  },
  {
    id: 'openai-compatible',
    title: 'Another service',
    text: 'Any OpenAI-compatible service. Some have a free tier, but may use your code for training: check their terms.',
  },
];
const FIELD = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';

export function AISettings({ notify }: { notify: (msg: string) => void }) {
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [provider, setProvider] = useState<AIProviderId>('ollama');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);

  const show = (s: AIStatus) => {
    setStatus(s);
    setKey('');
    const p = s.config?.provider ?? 'ollama';
    setProvider(p);
    setModel(s.config?.model ?? s.defaults[p]);
    setBaseUrl(s.config?.baseUrl ?? '');
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once
  useEffect(() => {
    api
      .ai()
      .then(show)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const run = async (work: () => Promise<AIStatus>, done: string) => {
    setError(null);
    try {
      show(await work());
      notify(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  if (!status) return <p className="mt-1 text-sm text-slate-500">{error ?? 'Loading…'}</p>;
  const env = provider === 'claude' ? 'ANTHROPIC_API_KEY' : 'ACE_AI_KEY';
  return (
    <div className="mt-1 space-y-4 text-sm">
      <p className="text-slate-600">
        {status.config
          ? `On: ${status.config.provider}, ${status.config.model}.`
          : 'Off. The rule-based check works without it.'}{' '}
        AI can find problems that fixed rules cannot see. It only reads and suggests.
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={provider === o.id}
            onClick={() => {
              setProvider(o.id);
              setModel(
                status.config?.provider === o.id ? status.config.model : status.defaults[o.id],
              );
            }}
            className={`rounded-xl p-3 text-left ring-1 ${provider === o.id ? 'bg-indigo-50 ring-2 ring-indigo-600' : 'ring-slate-200 hover:bg-slate-50'}`}
          >
            <div className="font-semibold">{o.title}</div>
            <div className="mt-1 text-xs text-slate-600">{o.text}</div>
          </button>
        ))}
      </div>

      {provider === 'openai-compatible' && (
        <label className="block font-medium">
          Base URL
          <input
            className={FIELD}
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://…/v1"
          />
        </label>
      )}
      <div>
        <label htmlFor="ace-model" className="font-medium">
          Model
        </label>
        {provider === 'claude' ? (
          <select
            id="ace-model"
            className={FIELD}
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            {status.claudeModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}: ${m.input} in / ${m.output} out per million tokens
              </option>
            ))}
          </select>
        ) : (
          <input
            id="ace-model"
            className={FIELD}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            list="ace-models"
          />
        )}
        <datalist id="ace-models">
          {provider === 'ollama' && status.ollamaModels?.map((m) => <option key={m} value={m} />)}
        </datalist>
      </div>

      {provider === 'ollama' &&
        (status.ollamaModels === null ? (
          <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
            Ollama is not running. Install it from ollama.com, start it, then run{' '}
            <code>ollama pull {model || status.defaults.ollama}</code> (about 2 GB for the suggested
            model).
          </p>
        ) : (
          !status.ollamaModels.includes(model) && (
            <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
              Model not installed yet. Run <code>ollama pull {model}</code>
            </p>
          )
        ))}

      {provider !== 'ollama' &&
        (status.canSaveKey ? (
          <label className="block font-medium">
            API key
            <input
              className={FIELD}
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={
                status.keySaved && status.config?.provider === provider
                  ? 'Saved. Leave empty to keep it.'
                  : `Paste your key, or leave empty to use ${env}`
              }
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Encrypted with your Windows login and kept on this computer.
            </span>
          </label>
        ) : (
          <p className="text-slate-600">
            Set your key in the <code>{env}</code> environment variable before starting ACE.
          </p>
        ))}

      {error && <p className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
      <div className="flex gap-2">
        <Button
          variant="primary"
          disabled={!model.trim()}
          onClick={() =>
            void run(
              () =>
                api.saveAI(
                  {
                    provider,
                    model: model.trim(),
                    ...(provider === 'openai-compatible' ? { baseUrl: baseUrl.trim() } : {}),
                  },
                  key.trim() || undefined,
                ),
              'AI settings saved.',
            )
          }
        >
          Save
        </Button>
        {status.config && (
          <Button onClick={() => void run(api.removeAI, 'AI is off. The saved key was deleted.')}>
            Turn off
          </Button>
        )}
      </div>
    </div>
  );
}
