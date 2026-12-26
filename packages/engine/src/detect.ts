import { AppModel, type PackageManager, Service, type Stack } from '@ace/schemas';
import { BUILTIN_ENV, findEnvUsages, isPublicEnvName, isSecretEnvName } from './env.js';
import { isTestOrExample } from './source.js';
import { dirOf, joinRel, type Workspace } from './workspace.js';

type Json = Record<string, unknown>;

export interface DetectedService {
  name: string;
  service: Service;
  /** Parsed package.json for Node services. */
  pkg?: Json | undefined;
}

export interface DetectedApp {
  model: AppModel;
  services: DetectedService[];
}

const JS_FRAMEWORKS: Record<string, string> = {
  next: 'Next.js',
  react: 'React',
  vue: 'Vue',
  svelte: 'Svelte',
  '@angular/core': 'Angular',
  express: 'Express',
  fastify: 'Fastify',
  koa: 'Koa',
  hono: 'Hono',
  '@nestjs/core': 'NestJS',
  vite: 'Vite',
};

const JS_DATABASES: Record<string, string> = {
  pg: 'postgres',
  '@aws-sdk/client-dynamodb': 'dynamodb',
  '@aws-sdk/lib-dynamodb': 'dynamodb',
  postgres: 'postgres',
  '@neondatabase/serverless': 'postgres',
  '@supabase/supabase-js': 'supabase',
  'drizzle-orm': 'sql-orm',
  prisma: 'sql-orm',
  '@prisma/client': 'sql-orm',
  mongoose: 'mongodb',
  mongodb: 'mongodb',
  mysql2: 'mysql',
  redis: 'redis',
  ioredis: 'redis',
  firebase: 'firebase',
  'firebase-admin': 'firebase',
};

const COMMON_SERVICE_DIRS = ['frontend', 'backend', 'client', 'server', 'web', 'api', 'app'];

/** Detect the services that make up an application. */
export async function detectApp(ws: Workspace, name?: string): Promise<DetectedApp> {
  const rootPkg = await readJson(ws, 'package.json');
  const candidates = new Set<string>();

  const workspaceGlobs = await workspacePatterns(ws, rootPkg);
  const monorepo = workspaceGlobs.length > 0;

  // Candidate service directories: anything holding a manifest that matches a workspace glob,
  // a conventional service folder, or the root.
  for (const file of ws.files) {
    const base = file.slice(file.lastIndexOf('/') + 1);
    if (base !== 'package.json' && base !== 'requirements.txt' && base !== 'pyproject.toml') {
      continue;
    }
    const dir = dirOf(file);
    if (dir === '.') {
      candidates.add('.');
      continue;
    }
    const depth = dir.split('/').length;
    if (workspaceGlobs.some((g) => matchesGlob(dir, g))) candidates.add(dir);
    else if (depth === 1 && COMMON_SERVICE_DIRS.includes(dir)) candidates.add(dir);
    else if (depth === 2 && /^(apps|services)\//.test(dir)) candidates.add(dir);
  }

  // Nothing at the usual places: use the nearest folders that hold an app (my-app/package.json).
  if (candidates.size === 0) {
    const dirs = ws.files
      .filter((f) => /(^|\/)(package\.json|requirements\.txt|pyproject\.toml)$/.test(f))
      .map(dirOf)
      .filter((d) => !isTestOrExample(`${d}/`));
    const depth = Math.min(...dirs.map((d) => d.split('/').length));
    if (depth <= 2) for (const d of dirs) if (d.split('/').length === depth) candidates.add(d);
  }

  const services: DetectedService[] = [];
  for (const dir of [...candidates].sort()) {
    const svc = (await detectNodeService(ws, dir)) ?? (await detectPythonService(ws, dir));
    if (!svc) continue;
    // Desktop app shells (Tauri) are installed on users' computers, not deployed.
    if (ws.has(joinRel(dir, 'src-tauri/tauri.conf.json'))) continue;
    // A root package.json that only orchestrates a monorepo is not itself a service.
    if (
      dir === '.' &&
      monorepo &&
      svc.service.stack === 'node' &&
      svc.service.frameworks.length === 0
    ) {
      continue;
    }
    services.push(svc);
  }

  // Name services uniquely.
  const used = new Set<string>();
  for (const s of services) {
    let n = s.service.path === '.' ? 'app' : (s.service.path.split('/').pop() ?? 'app');
    while (used.has(n)) n = `${n}-2`;
    used.add(n);
    s.name = n;
  }

  // Environment variables per service.
  for (const s of services) {
    const usages = await findEnvUsages(ws, filesOfService(ws, s.service.path, services));
    const names = [...new Set(usages.map((u) => u.name))].filter((n) => !BUILTIN_ENV.has(n)).sort();
    s.service.env = names.map((n) => ({
      name: n,
      secret: isSecretEnvName(n),
      public: isPublicEnvName(n),
      source: 'detected' as const,
    }));
  }

  const model = AppModel.parse({
    version: 1,
    name: name ?? (typeof rootPkg?.name === 'string' ? rootPkg.name : 'app'),
    monorepo,
    services: Object.fromEntries(services.map((s) => [s.name, s.service])),
  });
  return {
    model,
    services: services.map((s) => ({ ...s, service: model.services[s.name] ?? s.service })),
  };
}

/** Files that belong to a service, excluding nested services. */
export function filesOfService(
  ws: Workspace,
  path: string,
  services: readonly DetectedService[],
): string[] {
  const nested = services
    .map((s) => s.service.path)
    .filter((p) => p !== path && (path === '.' || p.startsWith(`${path}/`)));
  return ws.filesUnder(path).filter((f) => !nested.some((n) => f.startsWith(`${n}/`)));
}

async function detectNodeService(ws: Workspace, dir: string): Promise<DetectedService | null> {
  const pkg = await readJson(ws, joinRel(dir, 'package.json'));
  if (!pkg) return null;
  const deps = { ...asRecord(pkg.dependencies), ...asRecord(pkg.devDependencies) };
  const scripts = asRecord(pkg.scripts);
  const frameworks = Object.entries(JS_FRAMEWORKS)
    .filter(([d]) => d in deps)
    .map(([, f]) => f);
  const databases = [
    ...new Set(
      Object.entries(JS_DATABASES)
        .filter(([d]) => d in deps)
        .map(([, db]) => db),
    ),
  ];
  const hasServerFw = ['express', 'fastify', 'koa', 'hono', '@nestjs/core'].some((d) => d in deps);

  let stack: Stack = 'node';
  let confidence = 0.5;
  let port: number | undefined;
  if ('next' in deps) {
    stack = 'nextjs';
    confidence = 0.95;
    port = 3000;
  } else if ('vite' in deps && !hasServerFw) {
    stack = 'vite-static';
    confidence = 0.8;
  } else if (hasServerFw) {
    confidence = 0.85;
    port = await detectPort(ws, dir);
  } else if (typeof scripts.start !== 'string' && typeof scripts.dev !== 'string') {
    return null; // a library, not a deployable service
  }

  const pm = await detectPackageManager(ws, dir, pkg);
  const service = Service.parse({
    path: dir,
    stack,
    frameworks,
    packageManager: pm,
    build: typeof scripts.build === 'string' ? `${pm} run build` : undefined,
    start: typeof scripts.start === 'string' ? `${pm} start` : undefined,
    port,
    health: await detectHealthRoute(ws, dir),
    databases,
    confidence,
  });
  return { name: '', service, pkg };
}

async function detectPythonService(ws: Workspace, dir: string): Promise<DetectedService | null> {
  const req = (await ws.read(joinRel(dir, 'requirements.txt'))) ?? '';
  const pyproject = (await ws.read(joinRel(dir, 'pyproject.toml'))) ?? '';
  const all = `${req}\n${pyproject}`.toLowerCase();
  if (!req && !pyproject) return null;
  const isFastApi = /\bfastapi\b/.test(all);
  const frameworks = [
    ['fastapi', 'FastAPI'],
    ['django', 'Django'],
    ['flask', 'Flask'],
  ]
    .filter(([d]) => new RegExp(`\\b${d}\\b`).test(all))
    .map(([, f]) => f as string);
  const databases: string[] = [];
  if (/psycopg|asyncpg|sqlalchemy|sqlmodel/.test(all)) databases.push('postgres');
  if (/pymongo|motor/.test(all)) databases.push('mongodb');
  if (/\bredis\b/.test(all)) databases.push('redis');
  if (/supabase/.test(all)) databases.push('supabase');
  if (/pynamodb/.test(all)) databases.push('dynamodb');

  let pm: PackageManager = 'pip';
  if (ws.has(joinRel(dir, 'uv.lock'))) pm = 'uv';
  else if (ws.has(joinRel(dir, 'poetry.lock')) || /\[tool\.poetry\]/.test(pyproject)) pm = 'poetry';

  const service = Service.parse({
    path: dir,
    stack: isFastApi ? 'fastapi' : 'python',
    start: isFastApi ? await detectAsgiStart(ws, dir) : undefined,
    frameworks,
    packageManager: pm,
    port: isFastApi ? 8000 : undefined,
    health: await detectHealthRoute(ws, dir),
    databases,
    confidence: isFastApi ? 0.85 : 0.5,
  });
  return { name: '', service };
}

/** Finds `name = FastAPI(` and returns the uvicorn command for it, e.g. `uvicorn app.main:app`. */
async function detectAsgiStart(ws: Workspace, dir: string): Promise<string | undefined> {
  const prefix = dir === '.' ? '' : `${dir}/`;
  const files = ws
    .filesUnder(dir)
    .filter((p) => p.endsWith('.py') && !/(^|\/)(tests?|\.venv|venv)\//.test(p))
    .sort((a, b) => a.split('/').length - b.split('/').length)
    .slice(0, 400);
  for (const f of files) {
    const text = await ws.read(f);
    const m = text && /^(\w+)\s*=\s*FastAPI\(/m.exec(text);
    if (m?.[1]) {
      const mod = f
        .slice(prefix.length)
        .replace(/\.py$/, '')
        .replace(/\//g, '.')
        .replace(/\.__init__$/, '');
      return `uvicorn ${mod}:${m[1]}`;
    }
  }
  return undefined;
}

async function detectPort(ws: Workspace, dir: string): Promise<number | undefined> {
  for (const f of ws
    .filesUnder(dir)
    .filter((p) => /\.[cm]?[jt]s$/.test(p))
    .slice(0, 400)) {
    const text = await ws.read(f);
    const m = text && /(?:PORT\s*(?:\|\||\?\?)\s*|\.listen\(\s*)(\d{2,5})/.exec(text);
    if (m?.[1]) return Number(m[1]);
  }
  return undefined;
}

export async function detectHealthRoute(ws: Workspace, dir: string): Promise<string | undefined> {
  const files = ws.filesUnder(dir);
  for (const f of files) {
    const m = /(?:^|\/)app\/(?:api\/)?(health|healthz|status)\/route\.[jt]sx?$/.exec(f);
    if (m) return f.includes('/api/') ? `/api/${m[1]}` : `/${m[1]}`;
    if (/(?:^|\/)pages\/api\/(health|healthz)\.[jt]sx?$/.test(f)) return '/api/health';
  }
  for (const f of files.filter((p) => /\.(?:[cm]?[jt]s|py)$/.test(p)).slice(0, 600)) {
    const text = await ws.read(f);
    const m = text && /['"`](\/(?:api\/)?(?:health|healthz|ready|readyz|status))['"`]/.exec(text);
    if (m?.[1]) {
      // Express/Koa routers: router.get('/health') mounted with app.use('/api', router) is /api/health.
      const mount = /\.use\(\s*['"`](\/[\w-]+)['"`]\s*,\s*\w+/.exec(text ?? '');
      if (mount?.[1] && /Router\(/.test(text ?? '') && !m[1].startsWith(`${mount[1]}/`))
        return `${mount[1]}${m[1]}`;
      return m[1];
    }
  }
  return undefined;
}

async function workspacePatterns(ws: Workspace, rootPkg: Json | null): Promise<string[]> {
  const out: string[] = [];
  const w = rootPkg?.workspaces;
  if (Array.isArray(w)) out.push(...w.filter((x): x is string => typeof x === 'string'));
  else if (w && typeof w === 'object' && Array.isArray((w as Json).packages)) {
    out.push(
      ...((w as Json).packages as unknown[]).filter((x): x is string => typeof x === 'string'),
    );
  }
  const pnpmWs = await ws.read('pnpm-workspace.yaml');
  if (pnpmWs) {
    let inPackages = false;
    for (const line of pnpmWs.split(/\r?\n/)) {
      if (/^packages\s*:/.test(line)) {
        inPackages = true;
        continue;
      }
      if (inPackages) {
        const m = /^\s*-\s*['"]?([^'"#]+?)['"]?\s*$/.exec(line);
        if (m?.[1]) out.push(m[1]);
        else if (/^\S/.test(line)) inPackages = false;
      }
    }
  }
  return out.filter((p) => !p.startsWith('!')).map((p) => p.replace(/\/$/, ''));
}

function matchesGlob(dir: string, glob: string): boolean {
  const re = new RegExp(
    `^${glob
      .split('/')
      .map((seg) =>
        seg === '**' ? '.*' : seg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*'),
      )
      .join('/')}$`,
  );
  return re.test(dir);
}

async function detectPackageManager(
  ws: Workspace,
  dir: string,
  pkg: Json,
): Promise<PackageManager> {
  const fromField = (p: Json | null) => {
    if (typeof p?.packageManager !== 'string') return null;
    const n = p.packageManager.split('@')[0];
    return n === 'pnpm' || n === 'yarn' || n === 'bun' || n === 'npm' ? n : null;
  };
  const own = fromField(pkg) ?? fromField(await readJson(ws, 'package.json'));
  if (own) return own;
  for (const d of dir === '.' ? ['.'] : [dir, '.']) {
    if (ws.has(joinRel(d, 'pnpm-lock.yaml'))) return 'pnpm';
    if (ws.has(joinRel(d, 'yarn.lock'))) return 'yarn';
    if (ws.has(joinRel(d, 'bun.lock'))) return 'bun';
    if (ws.has(joinRel(d, 'package-lock.json'))) return 'npm';
  }
  return 'npm';
}

export async function readJson(ws: Workspace, path: string): Promise<Json | null> {
  const text = await ws.read(path);
  if (!text) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null;
  } catch {
    return null;
  }
}

export function asRecord(v: unknown): Json {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {};
}
