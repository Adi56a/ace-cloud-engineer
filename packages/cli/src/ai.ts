import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  type AIConfig,
  AIConfigSchema,
  type AIReview,
  CLAUDE_MODELS,
  createProvider,
  DEFAULT_MODEL,
  estimate,
  isLocal,
  listOllamaModels,
  planReview,
  type ReviewPlan,
  runReview,
} from '@ace/ai';
import { openSafety } from './safety.js';
import { aceHome } from './store.js';

const configFile = () => join(aceHome(), 'ai.json');
const keyFile = () => join(aceHome(), 'ai-key.dpapi');

async function save(file: string, text: string): Promise<void> {
  await mkdir(aceHome(), { recursive: true });
  await writeFile(`${file}.tmp`, text, { encoding: 'utf8', mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

export async function loadAIConfig(): Promise<AIConfig | null> {
  try {
    return AIConfigSchema.parse(JSON.parse(await readFile(configFile(), 'utf8')));
  } catch {
    return null;
  }
}

/** Windows encrypts with the user's login (DPAPI). The value travels over stdin, never as an argument. */
function dpapi(script: string, input: string): Promise<string> {
  return new Promise((ok, fail) => {
    // Direct .NET calls: PowerShell's own cmdlets load modules, which is slow and can fail.
    const setup =
      "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Security; $in = [Console]::In.ReadToEnd().Trim(); ";
    const args = ['-NoProfile', '-NonInteractive', '-Command', setup + script];
    const p = spawn('powershell.exe', args, {
      windowsHide: true,
      timeout: 60_000,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    let out = '';
    p.stdout.on('data', (d: Buffer) => {
      out += d.toString('utf8');
    });
    p.on('error', fail);
    p.on('close', (code) =>
      code === 0 && out.trim()
        ? ok(out.trim())
        : fail(new Error('Windows could not encrypt or read the API key. Try again.')),
    );
    p.stdin.end(input);
  });
}

async function saveKey(key: string): Promise<void> {
  if (process.platform !== 'win32')
    throw new Error(
      'Saving a key is only available on Windows. Set ANTHROPIC_API_KEY or ACE_AI_KEY instead.',
    );
  if (!/^[\x21-\x7e]{8,500}$/.test(key)) throw new Error('That does not look like an API key.');
  await save(
    keyFile(),
    await dpapi(
      "[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($in), $null, 'CurrentUser'))",
      key,
    ),
  );
}

export async function loadKey(config: AIConfig): Promise<string | undefined> {
  if (config.provider === 'ollama') return undefined;
  if (config.provider === 'openai-compatible' && process.env.ACE_AI_KEY)
    return process.env.ACE_AI_KEY;
  const saved = await readFile(keyFile(), 'utf8').catch(() => null);
  if (!saved) return undefined;
  return dpapi(
    "[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($in), $null, 'CurrentUser'))",
    saved,
  );
}

/** Save the AI choice. A saved key is deleted when it would go to a different service. */
export async function saveAI(input: unknown, key?: string): Promise<AIConfig> {
  const parsed = AIConfigSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Invalid AI settings.');
  const next = parsed.data;
  const old = await loadAIConfig();
  if (old?.provider !== next.provider || old.baseUrl !== next.baseUrl)
    await rm(keyFile(), { force: true });
  if (key && next.provider !== 'ollama') await saveKey(key);
  await save(configFile(), JSON.stringify(next, null, 2));
  return next;
}

export async function removeAI(): Promise<void> {
  await rm(configFile(), { force: true });
  await rm(keyFile(), { force: true });
}

export async function aiStatus() {
  const config = await loadAIConfig();
  return {
    config,
    local: config ? isLocal(config) : null,
    /** Never the key itself. */
    keySaved: (await readFile(keyFile(), 'utf8').catch(() => null)) !== null,
    canSaveKey: process.platform === 'win32',
    ollamaModels: await listOllamaModels(),
    claudeModels: CLAUDE_MODELS,
    defaults: DEFAULT_MODEL,
  };
}

export interface AIPreview {
  digest: string;
  local: boolean;
  provider: string;
  model: string;
  /** Host that receives the code, or null when it stays on this computer. */
  host: string | null;
  files: string[];
  skipped: string[];
  redactions: number;
  chars: number;
  cost: { typical: number; max: number } | null;
}

export async function previewAI(path: string): Promise<{ plan: ReviewPlan; preview: AIPreview }> {
  const config = await loadAIConfig();
  if (!config) throw new Error('AI is off. Choose an AI in Settings, or run: ace ai setup');
  const plan = await planReview(path, config);
  const local = isLocal(config);
  return {
    plan,
    preview: {
      digest: plan.digest,
      local,
      provider: config.provider,
      model: config.model,
      host: local
        ? null
        : config.provider === 'claude'
          ? 'api.anthropic.com'
          : new URL(config.baseUrl as string).host,
      files: plan.bundle.files.map((f) => f.path),
      skipped: plan.bundle.skipped,
      redactions: plan.bundle.redactions,
      chars: plan.bundle.chars,
      cost: estimate(plan),
    },
  };
}

/** Runs a planned review and records in the audit log that code was read by an AI. */
export async function executeAI(
  path: string,
  { plan, preview }: { plan: ReviewPlan; preview: AIPreview },
  onProgress?: (done: number, total: number) => void,
): Promise<AIReview> {
  const provider = createProvider(plan.config, await loadKey(plan.config));
  const { audit } = await openSafety();
  await audit.append('ai.review', {
    target: resolve(path),
    sentTo: preview.host ?? 'this computer',
    model: preview.model,
    files: preview.files.length,
    digest: plan.digest,
  });
  return runReview(plan, provider, { onProgress });
}

// ---------- command line ----------

const out = (s: string) => process.stdout.write(`${s}\n`);
const err = (s: string) => process.stderr.write(`${s}\n`);
/** AI text is untrusted: no control characters may reach the terminal. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: removing them is the point
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ');
const usd = (n: number) => (n > 0 && n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`);

export interface AIFlags {
  provider?: string | undefined;
  model?: string | undefined;
  baseUrl?: string | undefined;
  yes?: boolean | undefined;
  json?: boolean | undefined;
}

export async function cmdAI(sub: string | undefined, arg: string | undefined, flags: AIFlags) {
  switch (sub) {
    case undefined:
    case 'status':
      return status();
    case 'setup':
      return setup(flags);
    case 'off':
      await removeAI();
      out('AI is off. The saved settings and key were deleted.');
      return 0;
    case 'review':
      return review(arg ?? '.', flags);
    default:
      err(`Unknown: ace ai ${sub}. Use status, setup, review or off.`);
      return 2;
  }
}

async function status(): Promise<number> {
  const s = await aiStatus();
  if (!s.config) {
    out('AI is off (the rule-based check does not need it). Turn it on with one of:');
    out(
      '  ace ai setup --provider ollama     free, on this computer (needs ollama.com); small models miss a lot',
    );
    out('  ace ai setup --provider claude     paid per use, larger online models');
    out(
      '  ace ai setup --provider openai-compatible --base-url <https://…/v1> --model <name>\n                                     other services; some have a free tier',
    );
    return 0;
  }
  out(`AI: ${s.config.provider} · ${s.config.model}${s.local ? ' · runs on this computer' : ''}`);
  if (s.config.provider === 'ollama') {
    if (!s.ollamaModels) out('Ollama is not running. Install it from ollama.com and start it.');
    else if (!s.ollamaModels.includes(s.config.model))
      out(`Model not installed yet. Run: ollama pull ${s.config.model}`);
  }
  return 0;
}

async function setup(flags: AIFlags): Promise<number> {
  const provider = flags.provider ?? 'ollama';
  const config = await saveAI({
    provider,
    model: flags.model ?? DEFAULT_MODEL[provider as AIConfig['provider']] ?? '',
    ...(flags.baseUrl ? { baseUrl: flags.baseUrl } : {}),
  });
  if (config.provider !== 'ollama')
    out(
      `Key: add it in the app (ace ui → Settings), or set ${config.provider === 'claude' ? 'ANTHROPIC_API_KEY' : 'ACE_AI_KEY'}.`,
    );
  return status();
}

async function review(path: string, flags: AIFlags): Promise<number> {
  const planned = await previewAI(path);
  const p = planned.preview;
  if (!p.local && !flags.yes) {
    out(`This would send ${p.files.length} file(s) to ${p.host} (${p.model}):`);
    for (const f of p.files) out(`  ${f}`);
    if (p.skipped.length) out(`Too large, not sent: ${p.skipped.join(', ')}`);
    out(`${p.redactions} secret value(s) removed first. .env files are never sent.`);
    out(
      p.cost
        ? `Cost: about ${usd(p.cost.typical)}, at most ${usd(p.cost.max)}, charged by the AI provider.`
        : 'Cost: set by your AI provider; ACE does not know its price.',
    );
    out('\nNothing was sent. Add --yes to run the review.');
    return 0;
  }
  const r = await executeAI(path, planned, (done, total) => {
    if (!flags.json && done < total) err(`AI is reading your code (part ${done + 1} of ${total})…`);
  });
  if (flags.json) {
    out(JSON.stringify(r, null, 2));
    return 0;
  }
  for (const f of r.findings) {
    out(`\n${f.severity.toUpperCase()}  ${clean(f.title)}  (${f.confidence} confidence)`);
    out(`  ${f.file}:${f.line}  ${clean(f.quote)}`);
    out(`  Problem: ${clean(f.problem)}`);
    out(`  Fix: ${clean(f.fix)}`);
  }
  out(
    `\n${r.findings.length} possible problem(s) in ${r.filesReviewed} file(s), found by ${r.model}.`,
  );
  if (r.discarded) out(`${r.discarded} answer(s) dropped: the code they quoted does not exist.`);
  if (r.filesSkipped.length) out(`Too large, not reviewed: ${r.filesSkipped.join(', ')}`);
  if (r.cost !== null) out(`Cost: ${r.cost === 0 ? '$0 (local)' : usd(r.cost)}`);
  out('AI can be wrong: check each one before changing code. The score is not affected.');
  return 0;
}
