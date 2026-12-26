import { describe, expect, it } from 'vitest';
import { diagnose } from './diagnose.js';

const t0 = Date.parse('2026-12-22T10:00:00Z');
const line = (min: number, message: string) => ({ at: t0 + min * 60_000, message });

describe('diagnose', () => {
  it('finds a crash on start and links it to the deploy that caused it', () => {
    const out = diagnose(
      [
        line(1, 'INIT_START Runtime Version: provided'),
        line(2, 'Runtime exited with error: exit status 1'),
        line(3, 'Runtime exited with error: exit status 1'),
      ],
      [
        { at: '2026-12-22T09:00:00Z', image: 'old' },
        { at: '2026-12-22T10:05:00Z', image: 'bad', health: 'failure' },
      ],
    );
    expect(out[0]).toMatchObject({ id: 'crash-on-start', count: 2, severity: 'critical' });
    expect(out[0]?.cause).toContain('code 1');
    expect(out[0]?.likelyDeploy?.image).toBe('bad');
  });

  it.each([
    ["Error: Cannot find module 'express'", 'missing-module', 'express'],
    ["ModuleNotFoundError: No module named 'fastapi'", 'missing-module', 'fastapi'],
    ['Error: environment variable DATABASE_URL is missing', 'missing-env', 'DATABASE_URL'],
    ["KeyError: 'STRIPE_KEY'", 'missing-env', 'STRIPE_KEY'],
    ['Task timed out after 30.03 seconds', 'timeout', '30.03'],
    ['FATAL ERROR: Reached heap limit - JavaScript heap out of memory', 'out-of-memory', 'memory'],
    ['Error: connect ECONNREFUSED 10.0.0.5:5432', 'database-unreachable', 'ECONNREFUSED'],
    [
      'AccessDeniedException: User is not authorized to perform: s3:GetObject',
      'aws-permission',
      's3:GetObject',
    ],
    ['Unhandled Promise Rejection: TypeError: x is undefined', 'unhandled-error', 'TypeError'],
  ])('%s -> %s', (message, id, mentions) => {
    const [d] = diagnose([line(0, message)]);
    expect(d?.id).toBe(id);
    expect(`${d?.cause} ${d?.fix}`).toContain(mentions);
  });

  it.each(["KeyError: 'name'", 'config value is missing'])(
    'does not mistake ordinary code errors for a missing setting: %s',
    (message) => {
      expect(diagnose([line(0, message)]).map((d) => d.id)).not.toContain('missing-env');
    },
  );

  it('reads out-of-memory from a real Lambda REPORT line, and only when memory was used up', () => {
    const report = (used: number) =>
      `REPORT RequestId: 1 Duration: 9 ms Billed Duration: 10 ms Memory Size: 1024 MB Max Memory Used: ${used} MB`;
    expect(diagnose([line(0, report(1024))])[0]?.id).toBe('out-of-memory');
    expect(diagnose([line(0, report(120))])).toEqual([]);
  });

  it('shows the cause before the crash it leads to, even when the crash is logged more', () => {
    const crash = 'INIT_REPORT Init Duration: 9 ms Phase: init Status: error Runtime.ExitError';
    const out = diagnose([
      line(0, "Error: Cannot find module 'left-pad'"),
      line(1, crash),
      line(2, crash),
    ]);
    expect(out.map((d) => d.id)).toEqual(['missing-module', 'crash-on-start']);
  });

  it('names the error that stopped the app, not a database (real Lambda log)', () => {
    const adapter = (kind: string) =>
      `ERROR Lambda runtime invoke{requestId="59c4"}: lambda_runtime::layers::panic: hyper_util::client::legacy::Error(${kind})`;
    const found = diagnose(
      [
        "app.get('/crash', () => setTimeout(() => { throw new Error('Crash on purpose'); }, 10));",
        'Error: Crash on purpose',
        'at Timeout._onTimeout (/app/server.js:6:50)',
        'at listOnTimeout (node:internal/timers:585:17)',
        'Node.js v22.24.0',
        adapter('SendRequest, hyper::Error(IncompleteMessage)'),
        adapter(
          'Connect, ConnectError("tcp connect error", Os { code: 111, kind: ConnectionRefused, message: "Connection refused" })',
        ),
      ].map((message, i) => ({ at: 1000 + i, message })),
    );
    expect(found.map((d) => [d.id, d.count])).toEqual([['app-stopped', 2]]);
    expect(found[0]?.cause).toContain('Error: Crash on purpose (server.js:6)');
  });

  it('returns nothing for healthy logs', () => {
    expect(diagnose([line(0, 'listening on 8080'), line(1, 'GET /api/health 200')])).toEqual([]);
  });
});
