import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { AIConfig, createProvider, isLocal } from './providers.js';
import { redact } from './redact.js';
import { estimate, ground, planReview, runReview } from './review.js';

const APP = fileURLToPath(new URL('../../../evals/ai/notes-api', import.meta.url));
const LEAKY = fileURLToPath(new URL('../../../evals/corpus/next-leaky', import.meta.url));
const finding = {
  file: 'server.js',
  quote: "const { rows } = await db.query('SELECT * FROM notes WHERE id = $1', [req.params.id]);",
  title: 'Notes are not private',
  severity: 'high',
  pillar: 'security',
  problem: 'p',
  fix: 'f',
  confidence: 'high',
};

let server: Server | undefined;
afterEach(() => {
  server?.close();
  delete process.env.ACE_OLLAMA_URL;
  delete process.env.ANTHROPIC_BASE_URL;
});
async function fake(status: number, body: string): Promise<{ url: string; seen: string[] }> {
  const seen: string[] = [];
  server = createServer((req, res) => {
    let data = '';
    req.on('data', (d) => {
      data += d;
    });
    req.on('end', () => {
      seen.push(data);
      res.writeHead(status).end(body);
    });
  });
  const s = server;
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, seen };
}

describe('redact', () => {
  it('removes secret values and keeps line numbers', () => {
    const key = `sk-ant-${'a1B2'.repeat(10)}`;
    const src = [
      `const a = '${key}';`,
      `const password = "hunter2hunter2";`,
      `{ "client_secret": "abcdef123456" }`,
      `const url = 'postgres://admin:s3cretpw@db.example.com/app';`,
      `-----BEGIN ${'PRIVATE'} KEY-----`,
      'MIIabc',
      '-----END PRIVATE KEY-----',
      'const last = process.env.API_KEY;',
    ].join('\n');
    const { text, count } = redact(src);
    for (const s of [key, 'hunter2', 'abcdef123456', 's3cretpw', 'MIIabc'])
      expect(text).not.toContain(s);
    expect(count).toBe(5);
    expect(text.split('\n')[7]).toBe('const last = process.env.API_KEY;');
  });
});

describe('planReview', () => {
  it('never includes .env files or a hard-coded secret', async () => {
    const plan = await planReview(LEAKY, { provider: 'claude', model: 'claude-opus-5-6' });
    expect(plan.bundle.files.length).toBeGreaterThan(0);
    expect(plan.bundle.files.some((f) => f.path.includes('.env'))).toBe(false);
    expect(plan.requests.join('\n')).not.toMatch(/\bsk-[A-Za-z0-9_-]{32,}/);
  });

  it('changes the fingerprint with the destination, and knows the cost', async () => {
    const a = await planReview(APP, { provider: 'claude', model: 'claude-opus-5-6' });
    const b = await planReview(APP, { provider: 'ollama', model: 'm' });
    expect(a.digest).not.toBe(b.digest);
    expect(estimate(b)).toEqual({ typical: 0, max: 0 });
    const cost = estimate(a);
    expect(cost?.typical).toBeGreaterThan(0);
    expect(cost?.max).toBeLessThan(1);
  });
});

describe('ground', () => {
  it('keeps answers that quote real code and drops invented ones', async () => {
    const { bundle } = await planReview(APP, { provider: 'ollama', model: 'm' });
    const r = ground(
      {
        findings: [
          finding,
          {
            ...finding,
            quote:
              "INSERT INTO orders (user_id, plan, amount) VALUES ($1, $2, $3)', [ req.userId, plan",
          },
          { ...finding, quote: 'res' },
          { ...finding, quote: 'eval(req.body.everything)' },
          { ...finding, file: '../../etc/passwd' },
          { ...finding, severity: 'catastrophic' },
        ],
      },
      bundle.files,
    );
    expect(r.findings.map((f) => f.line)).toEqual([17, 35]);
    expect(r.discarded).toBe(4);
    expect(() => ground('nonsense', bundle.files)).toThrow(/unexpected format/);
  });
});

describe('providers', () => {
  it('allows only https or this computer', () => {
    const c = (baseUrl?: string) =>
      AIConfig.safeParse({ provider: 'openai-compatible', model: 'm', baseUrl }).success;
    expect(c('https://api.example.com/v1')).toBe(true);
    expect(c('http://127.0.0.1:1234/v1')).toBe(true);
    expect(c('http://api.example.com/v1')).toBe(false);
    expect(c()).toBe(false);
    expect(
      isLocal({ provider: 'openai-compatible', model: 'm', baseUrl: 'https://localhost.evil.com' }),
    ).toBe(false);
  });

  it('reviews with Ollama (streamed answer)', async () => {
    const json = JSON.stringify({ findings: [finding] });
    const { url, seen } = await fake(
      200,
      `${JSON.stringify({ message: { content: json.slice(0, 40) } })}\n${JSON.stringify({ message: { content: json.slice(40) }, done: true, prompt_eval_count: 9, eval_count: 4 })}\n`,
    );
    process.env.ACE_OLLAMA_URL = url;
    const config = { provider: 'ollama', model: 'm' } as const;
    const r = await runReview(await planReview(APP, config), createProvider(config));
    expect(r.findings[0]).toMatchObject({ file: 'server.js', line: 17 });
    expect(r).toMatchObject({ cost: 0, usage: { inputTokens: 9, outputTokens: 4 } });
    expect(seen[0]).toContain('SELECT * FROM notes');
  });

  it('reviews with Claude through the official SDK', async () => {
    const json = JSON.stringify({ findings: [finding] });
    const events = [
      {
        type: 'message_start',
        message: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-opus-5-6',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 1000, output_tokens: 1 },
        },
      },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: json } },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'message_delta',
        delta: { stop_reason: 'end_turn', stop_sequence: null },
        usage: { output_tokens: 500 },
      },
      { type: 'message_stop' },
    ];
    const { url, seen } = await fake(
      200,
      events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
    );
    process.env.ANTHROPIC_BASE_URL = url;
    const config = { provider: 'claude', model: 'claude-opus-5-6' } as const;
    const r = await runReview(await planReview(APP, config), createProvider(config, 'test-key'));
    expect(r.findings).toHaveLength(1);
    expect(r.cost).toBeCloseTo(0.014);
    const sent = JSON.parse(seen[0] ?? '{}');
    expect(sent).toMatchObject({
      model: 'claude-opus-5-6',
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema' } },
    });
  });

  it('refuses a remote Ollama address', async () => {
    process.env.ACE_OLLAMA_URL = 'http://192.0.2.1:11434';
    const p = createProvider({ provider: 'ollama', model: 'm' });
    const plan = await planReview(APP, { provider: 'ollama', model: 'm' });
    await expect(runReview(plan, p)).rejects.toThrow(/this computer/);
  });

  it('reviews with an OpenAI-compatible service and explains a bad key', async () => {
    const content = `\`\`\`json\n${JSON.stringify({ findings: [finding] })}\n\`\`\``;
    const good = await fake(200, JSON.stringify({ choices: [{ message: { content } }] }));
    const config = {
      provider: 'openai-compatible',
      model: 'm',
      baseUrl: `${good.url}/v1`,
    } as const;
    const plan = await planReview(APP, config);
    expect((await runReview(plan, createProvider(config, 'k'))).findings).toHaveLength(1);
    server?.close();
    const bad = { ...config, baseUrl: (await fake(401, '{}')).url };
    await expect(runReview(plan, createProvider(bad, 'k'))).rejects.toThrow(/API key/);
  });
});
