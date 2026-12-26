import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

export const ProviderId = z.enum(['ollama', 'claude', 'openai-compatible']);
export type ProviderId = z.infer<typeof ProviderId>;

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

export const AIConfig = z
  .object({
    provider: ProviderId,
    model: z
      .string()
      .regex(/^[\w.:/@-]{1,120}$/, 'Model names use letters, digits and . : / @ - _'),
    /** openai-compatible only, e.g. https://api.example.com/v1 */
    baseUrl: z.url().optional(),
  })
  .superRefine((c, ctx) => {
    if (c.provider !== 'openai-compatible') return;
    const u = c.baseUrl ? new URL(c.baseUrl) : null;
    if (!u) ctx.addIssue({ code: 'custom', message: 'This provider needs a base URL.' });
    else if (u.protocol !== 'https:' && !(u.protocol === 'http:' && LOOPBACK.has(u.hostname)))
      ctx.addIssue({ code: 'custom', message: 'The base URL must start with https://' });
    else if (u.username || u.password)
      ctx.addIssue({ code: 'custom', message: 'Do not put a login in the base URL.' });
  });
export type AIConfig = z.infer<typeof AIConfig>;

/** First entry is the default. USD per million tokens (list prices, December 2026). */
export const CLAUDE_MODELS = [
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6 (most capable)', input: 4, output: 20 },
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6 (half the price)', input: 2, output: 10 },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (cheapest)', input: 0.1, output: 0.5 },
] as const;

export const DEFAULT_MODEL: Record<ProviderId, string> = {
  ollama: 'qwen2.5-coder:3b',
  claude: CLAUDE_MODELS[0].id,
  'openai-compatible': '',
};

/** Characters per file, per request and in total. Small local models get small pieces. */
export const LIMITS: Record<ProviderId, { file: number; request: number; total: number }> = {
  ollama: { file: 20_000, request: 24_000, total: 120_000 },
  claude: { file: 60_000, request: 240_000, total: 240_000 },
  'openai-compatible': { file: 40_000, request: 80_000, total: 240_000 },
};
export const MAX_OUTPUT_TOKENS = 24_000;

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}
export interface AIProvider {
  generate(req: {
    system: string;
    user: string;
    schema: z.ZodType;
    signal?: AbortSignal | undefined;
  }): Promise<{ value: unknown; model: string; usage: Usage }>;
}

/** True when nothing leaves this computer. */
export function isLocal(c: AIConfig): boolean {
  if (c.provider === 'ollama') return true;
  return c.baseUrl !== undefined && c.provider === 'openai-compatible'
    ? LOOPBACK.has(new URL(c.baseUrl).hostname)
    : false;
}

/** ACE_OLLAMA_URL may change the port, never the machine: "local" must stay true. */
function ollamaUrl(): string {
  const url = new URL(process.env.ACE_OLLAMA_URL ?? 'http://127.0.0.1:11434');
  if (!LOOPBACK.has(url.hostname)) throw new Error('ACE_OLLAMA_URL must point to this computer.');
  return url.origin;
}

/** Installed models, or null when Ollama is not running. */
export async function listOllamaModels(): Promise<string[] | null> {
  try {
    const res = await fetch(`${ollamaUrl()}/api/tags`, { signal: AbortSignal.timeout(2000) });
    const body = (await res.json()) as { models?: { name: string }[] };
    return (body.models ?? []).map((m) => m.name);
  } catch {
    return null;
  }
}

export function createProvider(config: AIConfig, key?: string): AIProvider {
  const c = AIConfig.parse(config);
  if (c.provider === 'claude') return claude(c.model, key);
  if (c.provider === 'ollama') return ollama(c.model);
  return openAICompatible(c.model, c.baseUrl as string, key);
}

function parseJson(text: string): unknown {
  // Some models wrap JSON in a Markdown code fence.
  const body = /^\s*```(?:json)?\s*([\s\S]*?)```\s*$/.exec(text)?.[1] ?? text;
  try {
    return JSON.parse(body);
  } catch {
    throw new Error('The AI gave an incomplete or unreadable answer. Try again.');
  }
}

function claude(model: string, key?: string): AIProvider {
  // Without a saved key the SDK uses ANTHROPIC_API_KEY or an `ant auth login` sign-in.
  const client = new Anthropic(key ? { apiKey: key } : {});
  const canFallBack = !model.startsWith('claude-haiku');
  return {
    async generate({ system, user, schema, signal }) {
      let msg: Anthropic.Beta.BetaMessage;
      try {
        msg = await client.beta.messages
          .stream(
            {
              model,
              max_tokens: MAX_OUTPUT_TOKENS,
              system,
              messages: [{ role: 'user', content: user }],
              output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
              // Security-related code can trip a safety filter; let Anthropic use another model then.
              ...(canFallBack
                ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
                : {}),
            },
            signal ? { signal } : {},
          )
          .finalMessage();
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError)
          throw new Error('Claude did not accept the API key. Check it in Settings.');
        if (e instanceof Anthropic.RateLimitError)
          throw new Error('Claude is limiting requests right now. Try again in a minute.');
        throw e;
      }
      if (msg.stop_reason === 'refusal') throw new Error('Claude declined to review this code.');
      if (msg.stop_reason !== 'end_turn')
        throw new Error(`Claude stopped before finishing (${msg.stop_reason}). Try again.`);
      const text = msg.content.findLast((b) => b.type === 'text');
      return {
        value: parseJson(text?.type === 'text' ? text.text : ''),
        model: msg.model,
        usage: { inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens },
      };
    },
  };
}

function ollama(model: string): AIProvider {
  return {
    async generate({ system, user, schema, signal }) {
      const res = await fetch(`${ollamaUrl()}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        redirect: 'error',
        signal: signal ?? null,
        body: JSON.stringify({
          model,
          // Streaming keeps slow computers from hitting the HTTP timeout.
          stream: true,
          format: z.toJSONSchema(schema),
          options: { temperature: 0, num_ctx: 16_384, num_predict: 3000 },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
      }).catch((e: unknown) => {
        if (signal?.aborted) throw e;
        throw new Error('Ollama is not running. Install it from ollama.com and start it.');
      });
      if (res.status === 404) throw new Error(`Model not installed. Run: ollama pull ${model}`);
      if (!res.ok || !res.body) throw new Error(`Ollama error (HTTP ${res.status}).`);
      let text = '';
      let buffer = '';
      const usage: Usage = { inputTokens: 0, outputTokens: 0 };
      const take = (line: string) => {
        if (!line.trim()) return;
        const part = JSON.parse(line) as {
          message?: { content?: string };
          error?: string;
          prompt_eval_count?: number;
          eval_count?: number;
        };
        if (part.error) throw new Error(`Ollama: ${part.error}`);
        text += part.message?.content ?? '';
        usage.inputTokens = part.prompt_eval_count ?? usage.inputTokens;
        usage.outputTokens = part.eval_count ?? usage.outputTokens;
      };
      const decoder = new TextDecoder();
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) take(line);
      }
      take(buffer);
      return { value: parseJson(text), model, usage };
    },
  };
}

function openAICompatible(model: string, baseUrl: string, key?: string): AIProvider {
  return {
    async generate({ system, user, schema, signal }) {
      const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(key ? { authorization: `Bearer ${key}` } : {}),
        },
        // A redirect could carry the code and key to another host.
        redirect: 'error',
        signal: signal ?? null,
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `${system}\n\nAnswer with one JSON object that matches this JSON Schema:\n${JSON.stringify(z.toJSONSchema(schema))}`,
            },
            { role: 'user', content: user },
          ],
        }),
      });
      if (res.status === 401 || res.status === 403)
        throw new Error('The AI service did not accept the API key. Check it in Settings.');
      if (res.status === 429)
        throw new Error('The AI service says the limit is reached. Try again later.');
      if (!res.ok) throw new Error(`AI service error (HTTP ${res.status}).`);
      const body = (await res.json()) as {
        model?: string;
        choices?: { message?: { content?: string | null }; finish_reason?: string }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      return {
        value: parseJson(body.choices?.[0]?.message?.content ?? ''),
        model: body.model ?? model,
        usage: {
          inputTokens: body.usage?.prompt_tokens ?? 0,
          outputTokens: body.usage?.completion_tokens ?? 0,
        },
      };
    },
  };
}
