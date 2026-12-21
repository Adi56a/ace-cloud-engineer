import { execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { applyFixes, ENGINE_VERSION, planFixes, RULES, runCheck } from '@ace/engine';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

const IDLE_MS = 30 * 60 * 1000;

export interface UiOptions {
  port?: number | undefined;
  open?: boolean | undefined;
}

/** UI assets: from the @ace/ui package (npm/dev), or an `ace-ui` folder next to a standalone binary. */
function uiDistDir(): string {
  try {
    const require = createRequire(import.meta.url);
    return join(dirname(require.resolve('@ace/ui/package.json')), 'dist');
  } catch {
    return join(dirname(process.execPath), 'ace-ui');
  }
}

/**
 * Local visual interface. Security (docs/SECURITY.md rule 13): binds to 127.0.0.1 only,
 * requires a one-time token on every API call, validates Host/Origin against DNS rebinding,
 * and shuts down after 30 minutes without requests.
 */
export async function startUiServer(projectPath: string, opts: UiOptions): Promise<void> {
  const root = resolve(projectPath);
  const dist = uiDistDir();
  const token = randomBytes(24).toString('hex');
  let port = 0;
  let idle: NodeJS.Timeout | undefined;

  const server = createServer((req, res) => {
    clearTimeout(idle);
    idle = setTimeout(() => {
      process.stdout.write('ace ui: idle for 30 minutes, shutting down.\n');
      server.close();
      process.exit(0);
    }, IDLE_MS);
    handle(req, res).catch((e: unknown) => {
      send(res, 500, { error: e instanceof Error ? e.message : String(e) });
    });
  });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const allowedHost = `127.0.0.1:${port}`;
    if (req.headers.host !== allowedHost) return send(res, 403, { error: 'Invalid host' });
    const origin = req.headers.origin;
    if (origin && origin !== `http://${allowedHost}`)
      return send(res, 403, { error: 'Invalid origin' });

    const url = new URL(req.url ?? '/', `http://${allowedHost}`);
    if (url.pathname.startsWith('/api/')) {
      if (!validToken(req.headers['x-ace-token']))
        return send(res, 401, { error: 'Missing or invalid token' });
      return api(req, res, url.pathname);
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    return serveStatic(res, url.pathname);
  }

  function validToken(value: unknown): boolean {
    if (typeof value !== 'string' || value.length !== token.length) return false;
    return timingSafeEqual(Buffer.from(value), Buffer.from(token));
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    if (path === '/api/report' && req.method === 'GET') {
      const { report } = await runCheck(root);
      const rules = RULES.map(({ id, title, why, howToFix, fix, severity, pillar }) => ({
        id,
        title,
        why,
        howToFix,
        fix,
        severity,
        pillar,
      }));
      return send(res, 200, { report, rules, version: ENGINE_VERSION });
    }
    if ((path === '/api/fix/preview' || path === '/api/fix/apply') && req.method === 'POST') {
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
        return send(res, 415, { error: 'JSON required' });
      }
      const body = (await readBody(req)) as { ids?: unknown };
      const ids = Array.isArray(body.ids)
        ? body.ids.filter((x): x is string => typeof x === 'string')
        : [];
      const result = await runCheck(root);
      const plan = await planFixes(result, ids);
      if (path === '/api/fix/preview') {
        return send(res, 200, {
          diff: plan.diff,
          findingIds: plan.findingIds,
          files: plan.patches.map((p) => p.path),
        });
      }
      const written = await applyFixes(root, plan.patches);
      return send(res, 200, { written, findingIds: plan.findingIds });
    }
    return send(res, 404, { error: 'Not found' });
  }

  async function serveStatic(res: ServerResponse, pathname: string): Promise<void> {
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
    const file = normalize(join(dist, rel));
    if (!file.startsWith(dist + sep)) return send(res, 403, { error: 'Forbidden' });
    let data: Buffer;
    let type = MIME[extname(file)] ?? 'application/octet-stream';
    try {
      data = await readFile(file);
    } catch {
      data = await readFile(join(dist, 'index.html'));
      type = MIME['.html'] as string;
    }
    res.writeHead(200, {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy':
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
    });
    res.end(data);
  }

  await new Promise<void>((ok) => server.listen(opts.port ?? 0, '127.0.0.1', ok));
  const addr = server.address();
  port = typeof addr === 'object' && addr ? addr.port : 0;
  const url = `http://127.0.0.1:${port}/#token=${token}`;
  process.stdout.write(`ACE UI running for ${root}\n  ${url}\nPress Ctrl+C to stop.\n`);
  if (opts.open !== false) openBrowser(url);
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > 100_000) {
        fail(new Error('Body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        fail(new Error('Invalid JSON'));
      }
    });
    req.on('error', fail);
  });
}

function openBrowser(url: string): void {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  execFile(cmd, args as string[], { windowsHide: true }, () => {});
}
