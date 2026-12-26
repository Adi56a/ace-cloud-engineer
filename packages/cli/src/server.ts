import { execFile } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AIReview } from '@ace/ai';
import { applyFixes, ENGINE_VERSION, planFixes, RULES, runCheck } from '@ace/engine';
import { RISK_LABEL, sha256 } from '@ace/safety';
import { aiStatus, executeAI, previewAI, removeAI, saveAI } from './ai.js';
import { diagnoseApp } from './diagnose.js';
import { cloneRepo, listRepos } from './github.js';
import { decideRequest, openSafety, runApproved } from './safety.js';
import { createSample } from './sample.js';
import { ProjectStore } from './store.js';
import { shipConnect, shipView, shipWrite } from './wizard.js';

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
/** Origins of the Tauri webview on Windows/Linux and macOS. */
const DESKTOP_ORIGINS = ['http://tauri.localhost', 'https://tauri.localhost', 'tauri://localhost'];

export interface ServerOptions {
  /** Project to open first (ace ui [path]). */
  projectPath?: string | undefined;
  port?: number | undefined;
  open?: boolean | undefined;
  /** Desktop sidecar mode: allow the Tauri origin, print {port, token} as JSON, no idle timeout. */
  desktop?: boolean | undefined;
}

/** UI assets: next to the published npm bundle, from the @ace/ui package (development), or an `ace-ui` folder next to a standalone binary. */
function uiDistDir(): string {
  const published = join(dirname(fileURLToPath(import.meta.url)), 'ace-ui');
  if (existsSync(published)) return published;
  try {
    const require = createRequire(import.meta.url);
    return join(dirname(require.resolve('@ace/ui/package.json')), 'dist');
  } catch {
    return join(dirname(process.execPath), 'ace-ui');
  }
}

interface AIJob {
  state: 'running' | 'done' | 'failed';
  done: number;
  total: number;
  review?: AIReview;
  error?: string;
}

/**
 * Local engine server used by `ace ui` (browser) and ACE Desktop (sidecar).
 * Security (docs/SECURITY.md rules 11–15): binds to 127.0.0.1 only, one-time token on every
 * API call, Host/Origin validation against DNS rebinding and other websites.
 */
export async function startServer(opts: ServerOptions): Promise<void> {
  const store = await ProjectStore.open();
  const initial = opts.projectPath ? await store.add(opts.projectPath) : undefined;
  const dist = uiDistDir();
  const token = randomBytes(24).toString('hex');
  let port = 0;
  let idle: NodeJS.Timeout | undefined;
  /** Latest AI review per project; kept in memory until the app closes. */
  const aiJobs = new Map<string, AIJob>();

  const server = createServer((req, res) => {
    if (!opts.desktop) {
      clearTimeout(idle);
      idle = setTimeout(() => {
        process.stdout.write('ace: idle for 30 minutes, shutting down.\n');
        process.exit(0);
      }, IDLE_MS);
    }
    handle(req, res).catch((e: unknown) =>
      send(res, 500, { error: e instanceof Error ? e.message : String(e) }),
    );
  });

  function allowedOrigin(origin: string | undefined): boolean {
    if (!origin) return true;
    if (origin === `http://127.0.0.1:${port}`) return true;
    return Boolean(opts.desktop) && DESKTOP_ORIGINS.includes(origin);
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.headers.host !== `127.0.0.1:${port}`) return send(res, 403, { error: 'Invalid host' });
    const origin = req.headers.origin;
    if (!allowedOrigin(origin)) return send(res, 403, { error: 'Invalid origin' });
    if (origin && origin !== `http://127.0.0.1:${port}`) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-methods': 'GET, POST, DELETE',
        'access-control-allow-headers': 'content-type, x-ace-token',
        'access-control-max-age': '600',
      });
      res.end();
      return;
    }
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    if (url.pathname.startsWith('/api/')) {
      if (!validToken(req.headers['x-ace-token']))
        return send(res, 401, { error: 'Missing or invalid token' });
      return api(req, res, url.pathname, url.searchParams);
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    return serveStatic(res, url.pathname);
  }

  function validToken(value: unknown): boolean {
    if (typeof value !== 'string' || value.length !== token.length) return false;
    return timingSafeEqual(Buffer.from(value), Buffer.from(token));
  }

  async function api(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
    query: URLSearchParams,
  ): Promise<void> {
    const method = req.method ?? 'GET';
    if (path === '/api/info' && method === 'GET') {
      return send(res, 200, {
        version: ENGINE_VERSION,
        mode: opts.desktop ? 'desktop' : 'browser',
        initialProjectId: initial?.id ?? null,
        dataDir: dirname(store.file()),
      });
    }
    if (path === '/api/rules' && method === 'GET') {
      return send(
        res,
        200,
        RULES.map(({ id, title, why, howToFix, fix, severity, pillar }) => ({
          id,
          title,
          why,
          howToFix,
          fix,
          severity,
          pillar,
        })),
      );
    }
    if (path === '/api/requests' && method === 'GET') {
      const s = await openSafety();
      const now = new Date();
      return send(
        res,
        200,
        (await s.requests.list()).map((e) => ({
          ...e.request,
          status: e.status,
          expired: e.status === 'pending' && new Date(e.request.expiresAt) <= now,
          riskLabel: RISK_LABEL[e.request.risk],
          approvedBy: e.approval?.approvedBy,
        })),
      );
    }
    const rq = /^\/api\/requests\/([0-9a-f-]{36})\/(approve|reject)$/.exec(path);
    if (rq && method === 'POST') {
      const body = await jsonBody(req);
      try {
        const done = await decideRequest(rq[1] as string, rq[2] as 'approve' | 'reject', {
          confirm: typeof body.confirm === 'string' ? body.confirm : undefined,
          how: 'app',
        });
        return send(res, 200, { id: done.request.id, status: done.status });
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (path === '/api/audit' && method === 'GET') {
      const s = await openSafety();
      const broken = await s.audit.verify();
      const entries = await s.audit.entries();
      return send(res, 200, {
        intact: !broken,
        brokenAt: broken?.seq ?? null,
        total: entries.length,
        entries: entries.slice(-100).reverse(),
      });
    }
    if (path === '/api/ai' && method === 'GET') return send(res, 200, await aiStatus());
    if (path === '/api/ai' && method === 'DELETE') {
      await removeAI();
      return send(res, 200, await aiStatus());
    }
    if (path === '/api/ai' && method === 'POST') {
      const body = await jsonBody(req);
      try {
        await saveAI(body.config, typeof body.key === 'string' ? body.key.trim() : undefined);
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
      return send(res, 200, await aiStatus());
    }
    if (path === '/api/projects' && method === 'GET') return send(res, 200, store.list());
    if (path === '/api/projects' && method === 'POST') {
      const body = await jsonBody(req);
      if (typeof body.path !== 'string' || !body.path)
        return send(res, 400, { error: 'path is required' });
      return send(res, 200, await store.add(body.path));
    }

    if (path === '/api/sample' && method === 'POST')
      return send(res, 200, await store.add(await createSample(dirname(store.file()))));
    if (path === '/api/github' && method === 'GET') return send(res, 200, await listRepos());
    if (path === '/api/github/import' && method === 'POST') {
      const body = await jsonBody(req);
      try {
        return send(res, 200, await store.add(await cloneRepo(String(body.repo ?? ''))));
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }

    const m = /^\/api\/projects\/([0-9a-f-]{36})(\/[a-z/]+)?$/.exec(path);
    if (!m) return send(res, 404, { error: 'Not found' });
    const project = store.get(m[1] as string);
    if (!project) return send(res, 404, { error: 'Unknown project' });
    const action = m[2] ?? '';

    if (action === '' && method === 'DELETE') {
      await store.remove(project.id);
      return send(res, 200, { removed: project.id });
    }
    if (action === '/report' && method === 'GET') {
      const { report } = await runCheck(project.path, {
        online: query.get('online') === '1',
      });
      await store.record(project.id, report);
      return send(res, 200, { project: store.get(project.id), report });
    }
    if (action === '/history' && method === 'GET') return send(res, 200, store.history(project.id));
    if (action === '/ai' && method === 'GET') return send(res, 200, aiJobs.get(project.id) ?? null);
    if (action === '/ai/preview' && method === 'POST')
      return send(res, 200, (await previewAI(project.path)).preview);
    if (action === '/ai/run' && method === 'POST') {
      if (aiJobs.get(project.id)?.state === 'running')
        return send(res, 409, { error: 'An AI review is already running.' });
      const body = await jsonBody(req);
      const job: AIJob = { state: 'running', done: 0, total: 1 };
      const previous = aiJobs.get(project.id);
      aiJobs.set(project.id, job);
      const restore = () => {
        if (previous) aiJobs.set(project.id, previous);
        else aiJobs.delete(project.id);
      };
      let planned: Awaited<ReturnType<typeof previewAI>>;
      try {
        planned = await previewAI(project.path);
      } catch (e) {
        restore();
        throw e;
      }
      // Send only what the user saw and confirmed.
      if (planned.preview.digest !== body.digest) {
        restore();
        return send(res, 409, {
          error: 'Your code changed since the preview. Please check again.',
        });
      }
      void executeAI(project.path, planned, (done, total) => {
        job.done = done;
        job.total = total;
      }).then(
        (review) => Object.assign(job, { state: 'done', review }),
        (e: unknown) =>
          Object.assign(job, {
            state: 'failed',
            error: e instanceof Error ? e.message : String(e),
          }),
      );
      return send(res, 202, job);
    }
    if (action === '/ship' && method === 'GET') return send(res, 200, await shipView(project.path));
    if (action.startsWith('/ship/') && method === 'POST') {
      const body = await jsonBody(req);
      try {
        if (action === '/ship/write') return send(res, 200, await shipWrite(project.path, body));
        if (action === '/ship/connect')
          return send(res, 200, await shipConnect(project.path, body));
        if (action === '/ship/diagnose') return send(res, 200, await diagnoseApp(project.path, {}));
      } catch (e) {
        return send(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if ((action === '/fix/preview' || action === '/fix/apply') && method === 'POST') {
      const body = await jsonBody(req);
      const ids = Array.isArray(body.ids)
        ? body.ids.filter((x): x is string => typeof x === 'string')
        : [];
      const plan = await planFixes(await runCheck(project.path), ids);
      if (action === '/fix/preview') {
        return send(res, 200, {
          diff: plan.diff,
          findingIds: plan.findingIds,
          files: plan.patches.map((p) => p.path),
        });
      }
      const written = await runApproved(
        {
          type: 'fix.apply',
          environment: 'local',
          target: project.path,
          params: { findings: Math.max(1, plan.findingIds.length) },
          planHash: sha256(plan.diff),
          reason: 'Applied from the ACE app',
        },
        () => applyFixes(project.path, plan.patches),
      );
      return send(res, 200, { written, findingIds: plan.findingIds });
    }
    return send(res, 404, { error: 'Not found' });
  }

  async function jsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
    if (!String(req.headers['content-type'] ?? '').startsWith('application/json'))
      throw new Error('JSON required');
    const v = await readBody(req);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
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

  if (opts.desktop) {
    // The desktop shell reads this line to connect, and stops us by closing stdin.
    process.stdout.write(`${JSON.stringify({ port, token })}\n`);
    process.stdin.resume();
    process.stdin.on('end', () => process.exit(0));
    return;
  }
  const hash = initial ? `#token=${token}&project=${initial.id}` : `#token=${token}`;
  const url = `http://127.0.0.1:${port}/${hash}`;
  process.stdout.write(`ACE is running at\n  ${url}\nPress Ctrl+C to stop.\n`);
  if (opts.open !== false) openBrowser(url);
}

function send(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return;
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
