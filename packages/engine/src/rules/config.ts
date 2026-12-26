import { asRecord, readJson } from '../detect.js';
import { BUILTIN_ENV, findEnvUsages, parseEnvNames } from '../env.js';
import { isCode, isTestOrExample, isToolingConfig, lineAt } from '../source.js';
import { joinRel } from '../workspace.js';
import type { RawFinding, Rule, RuleContext } from './types.js';

const EXAMPLE_NAMES = ['.env.example', '.env.sample', '.env.template', '.env.local.example'];

async function declaredEnv(
  ctx: RuleContext,
  dir: string,
): Promise<{ names: Set<string>; file: string | null }> {
  const names = new Set<string>();
  let file: string | null = null;
  for (const d of dir === '.' ? ['.'] : [dir, '.']) {
    for (const n of EXAMPLE_NAMES) {
      const p = joinRel(d, n);
      const text = await ctx.ws.read(p);
      if (text === null) continue;
      if (file === null && d === dir) file = p;
      for (const name of parseEnvNames(text)) names.add(name);
    }
  }
  return { names, file };
}

export const undocumentedEnv: Rule = {
  id: 'ACE-CFG-001',
  pillar: 'configuration',
  severity: 'high',
  title: 'Environment variables used but not documented',
  why: 'Your code reads these variables, but nothing lists them. When you deploy, they are easy to forget. The app then starts and fails at runtime, often only on the page that needs the missing value.',
  howToFix:
    'List every variable in a .env.example file (names only, no real values) and set each one in your hosting provider.',
  fix: 'auto',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      const usages = (await findEnvUsages(ctx.ws, ctx.filesOf(svc))).filter(
        (u) => !BUILTIN_ENV.has(u.name) && !isTestOrExample(u.file),
      );
      const { names } = await declaredEnv(ctx, svc.service.path);
      const missing = [...new Set(usages.map((u) => u.name))].filter((n) => !names.has(n)).sort();
      if (missing.length === 0) continue;
      const first = usages.find((u) => u.name === missing[0]);
      out.push({
        message: `${missing.length} variable(s) used by "${svc.name}" are missing from .env.example: ${missing.join(', ')}.`,
        service: svc.name,
        file: first?.file,
        line: first?.line,
        evidence: missing.join(','),
        fixable: true,
      });
    }
    return out;
  },
  async applyFix(ctx, finding) {
    const svc = ctx.app.services.find((s) => s.name === finding.service);
    if (!svc || !finding.evidence) return [];
    const { file } = await declaredEnv(ctx, svc.service.path);
    const path = file ?? joinRel(svc.service.path, '.env.example');
    const before = await ctx.ws.read(path);
    const lines = finding.evidence.split(',').map((n) => `${n}=`);
    const header =
      '# Added by ACE: set these in your hosting provider. Never commit real values.\n';
    const after =
      before === null
        ? `${header}${lines.join('\n')}\n`
        : `${before.replace(/\s*$/, '\n')}\n${header}${lines.join('\n')}\n`;
    return [{ path, before, after }];
  },
};

const LOCAL_URL = /['"`](https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?[^'"`\s]*)['"`]/g;

export const hardcodedLocalhost: Rule = {
  id: 'ACE-CFG-002',
  pillar: 'configuration',
  severity: 'high',
  title: 'Hardcoded localhost URL',
  why: '"localhost" means "this computer". In production it points at the visitor\'s own machine or the server itself, so these requests fail after deployment.',
  howToFix:
    'Read the URL from an environment variable (for example API_URL / NEXT_PUBLIC_API_URL) and set the production value in your hosting provider.',
  fix: 'guided',
  async check(ctx) {
    const { ws } = ctx;
    const out: RawFinding[] = [];
    // Only deployable services matter: local tools and libraries may use localhost on purpose.
    const files = ctx.app.services.flatMap((svc) => ctx.filesOf(svc));
    for (const file of files) {
      if (!isCode(file) || isTestOrExample(file) || isToolingConfig(file)) continue;
      const text = await ws.read(file);
      if (!text) continue;
      LOCAL_URL.lastIndex = 0;
      for (const m of text.matchAll(LOCAL_URL)) {
        const lineStart = text.lastIndexOf('\n', m.index ?? 0) + 1;
        const lineEnd = text.indexOf('\n', m.index ?? 0);
        const lineText = text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
        // `NODE_ENV === 'production' ? … : 'http://localhost'` may span a few lines.
        const before = text.slice(0, lineStart).split('\n').slice(-4).join('\n');
        if (/NODE_ENV|env\.(?:DEV|PROD)\b|(?:\|\||\?\?)\s*$/.test(before)) continue;
        // `process.env.X || 'http://localhost'` is a dev fallback, not a hardcoded value.
        if (/(process\.env|import\.meta\.env|os\.environ|os\.getenv|\?\?|\|\|)/.test(lineText))
          continue;
        if (/^\s*(\/\/|#|\*)/.test(lineText)) continue;
        out.push({
          message: `${file} contains the hardcoded URL ${m[1]}.`,
          file,
          line: lineAt(text, m.index ?? 0),
          evidence: m[1],
        });
        break; // one finding per file keeps the report readable
      }
    }
    return out;
  },
};

const DEV_START =
  /\b(next\s+dev|nodemon|ts-node-dev|tsx\s+watch|node\s+--watch|react-scripts\s+start|vite(?:\s+dev)?(?=\s|$)|nuxt\s+dev|astro\s+dev)/;
const PY_DEV = /--reload\b|\bfastapi\s+dev\b|flask\s+run\s+--debug|manage\.py\s+runserver/;

export const devServerStart: Rule = {
  id: 'ACE-CFG-003',
  pillar: 'configuration',
  severity: 'high',
  title: 'Production start command runs a development server',
  why: 'Development servers are slow, use a lot of memory, reload on file changes and may show detailed errors to visitors. They are not built to handle real traffic.',
  howToFix:
    'Build the app once and start it with the production command (for example "next build" + "next start", or "node dist/index.js"). Python: run uvicorn/gunicorn without --reload.',
  fix: 'auto',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      const scripts = asRecord(svc.pkg?.scripts);
      const pkgPath = joinRel(svc.service.path, 'package.json');
      const start = scripts.start;
      if (typeof start === 'string' && DEV_START.test(start)) {
        out.push({
          message: `"${svc.name}" uses a development server as its start script: "${start}".`,
          service: svc.name,
          file: pkgPath,
          evidence: start,
          fixable:
            svc.service.stack === 'nextjs' || /\bnodemon\b|node\s+--watch|tsx\s+watch/.test(start),
        });
      } else if (svc.service.stack === 'nextjs' && typeof start !== 'string') {
        out.push({
          message: `"${svc.name}" (Next.js) has no "start" script, so hosts will fall back to "dev" or fail.`,
          service: svc.name,
          file: pkgPath,
          evidence: '',
          fixable: true,
        });
      }
      if (svc.service.stack === 'fastapi' || svc.service.stack === 'python') {
        for (const name of ['Procfile', 'Dockerfile', 'start.sh']) {
          const p = joinRel(svc.service.path, name);
          const text = await ctx.ws.read(p);
          const m = text && PY_DEV.exec(text);
          if (text && m) {
            out.push({
              message: `${p} starts Python in development mode (${m[0]}).`,
              service: svc.name,
              file: p,
              line: lineAt(text, m.index),
            });
          }
        }
      }
    }
    return out;
  },
  async applyFix(ctx, finding) {
    const svc = ctx.app.services.find((s) => s.name === finding.service);
    if (!svc?.pkg || !finding.file) return [];
    const before = await ctx.ws.read(finding.file);
    if (before === null) return [];
    const pkg = (await readJson(ctx.ws, finding.file)) ?? {};
    const scripts = { ...asRecord(pkg.scripts) };
    const start = typeof scripts.start === 'string' ? scripts.start : '';
    if (svc.service.stack === 'nextjs') {
      if (typeof scripts.dev !== 'string' && start) scripts.dev = start;
      scripts.start = 'next start';
      if (typeof scripts.build !== 'string') scripts.build = 'next build';
    } else {
      if (typeof scripts.dev !== 'string') scripts.dev = start;
      scripts.start = start
        .replace(/\bnodemon\b/, 'node')
        .replace(/node\s+--watch\s+/, 'node ')
        .replace(/tsx\s+watch\b/, 'tsx');
    }
    const indent = /^(\s+)"/m.exec(before)?.[1] ?? '  ';
    const after = `${JSON.stringify({ ...pkg, scripts }, null, indent)}\n`;
    return [{ path: finding.file, before, after }];
  },
};

export const runtimeNotPinned: Rule = {
  id: 'ACE-CFG-005',
  pillar: 'configuration',
  severity: 'low',
  title: 'Runtime version is not pinned',
  why: 'Without a pinned Node.js or Python version, your host picks one. A new major version can break the build or behave differently than on your computer.',
  howToFix:
    'Add a .nvmrc (Node.js) or .python-version (Python) file with the version you develop and test with.',
  fix: 'auto',
  async check(ctx) {
    const out: RawFinding[] = [];
    const rootPkg = await readJson(ctx.ws, 'package.json');
    for (const svc of ctx.app.services) {
      const dir = svc.service.path;
      const dirs = dir === '.' ? ['.'] : [dir, '.'];
      if (svc.pkg) {
        const engines = asRecord(svc.pkg.engines).node ?? asRecord(rootPkg?.engines).node;
        const file = dirs.some(
          (d) => ctx.ws.has(joinRel(d, '.nvmrc')) || ctx.ws.has(joinRel(d, '.node-version')),
        );
        if (!engines && !file) {
          out.push({
            message: `"${svc.name}" does not pin a Node.js version.`,
            service: svc.name,
            evidence: 'node',
            fixable: true,
          });
        }
      } else {
        const pyproject = (await ctx.ws.read(joinRel(dir, 'pyproject.toml'))) ?? '';
        const pinned =
          /requires-python|python\s*=/.test(pyproject) ||
          dirs.some(
            (d) =>
              ctx.ws.has(joinRel(d, '.python-version')) || ctx.ws.has(joinRel(d, 'runtime.txt')),
          );
        if (!pinned) {
          out.push({
            message: `"${svc.name}" does not pin a Python version.`,
            service: svc.name,
            evidence: 'python',
            fixable: true,
          });
        }
      }
    }
    return out;
  },
  async applyFix(ctx, finding) {
    const svc = ctx.app.services.find((s) => s.name === finding.service);
    if (!svc) return [];
    const isNode = finding.evidence === 'node';
    const path = joinRel(svc.service.path, isNode ? '.nvmrc' : '.python-version');
    if (ctx.ws.has(path)) return [];
    return [{ path, before: null, after: isNode ? '22\n' : '3.12\n' }];
  },
};
