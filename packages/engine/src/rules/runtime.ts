import { astOf, child, children, dotted, isCall, isFunction, type Node, walk } from '../ast.js';
import { asRecord } from '../detect.js';
import { BUILTIN_ENV, isPublicEnvName } from '../env.js';
import {
  hasUseClient,
  isCode,
  isTestOrExample,
  isToolingConfig,
  lineAt,
  stripJsComments,
} from '../source.js';
import { joinRel } from '../workspace.js';
import { isLlmCall, lacksTokenLimit, PY_LLM, pyCall } from './llm.js';
import type { RawFinding, Rule } from './types.js';

const production = (f: string) => isCode(f) && !isTestOrExample(f) && !isToolingConfig(f);
const depsOf = (pkg: Record<string, unknown> | undefined) => ({
  ...asRecord(pkg?.dependencies),
  ...asRecord(pkg?.devDependencies),
});

/** The number literal that fixes the port: in `.listen(3000)` or in `const PORT = 3000`. */
function fixedPort(ast: Node): Node | null {
  const constants = new Map<string, Node>();
  let found: Node | null = null;
  walk(ast, (n) => {
    if (n.type === 'VariableDeclarator') {
      const init = child(n, 'init');
      const name = child(n, 'id')?.name;
      if (init?.type === 'NumericLiteral' && typeof name === 'string') constants.set(name, init);
    }
    if (found || !isCall(n) || !/\.listen$/.test(dotted(child(n, 'callee')))) return;
    let arg = children(n, 'arguments')[0];
    if (arg?.type === 'ObjectExpression')
      arg = child(
        children(arg, 'properties').find((p) => child(p, 'key')?.name === 'port'),
        'value',
      );
    const literal = arg?.type === 'Identifier' ? constants.get(String(arg.name)) : arg;
    if (literal?.type === 'NumericLiteral' && Number(literal.value) > 0) found = literal;
  });
  return found;
}

export const fixedServerPort: Rule = {
  id: 'ACE-CFG-004',
  pillar: 'configuration',
  severity: 'medium',
  title: 'Server ignores the PORT setting',
  why: 'Hosting platforms choose the port and tell your app through the PORT variable. If your server always uses its own number, the platform cannot reach it and the deploy fails.',
  howToFix:
    'Read the port from the environment, for example "Number(process.env.PORT) || 3000" or, in Python, int(os.getenv("PORT", "8000")).',
  fix: 'auto',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      const { stack } = svc.service;
      if (stack === 'nextjs' || stack === 'vite-static') continue;
      for (const file of ctx.filesOf(svc).filter(production)) {
        const text = (await ctx.ws.read(file)) ?? '';
        if (file.endsWith('.py')) {
          const m = /(?:uvicorn\.run|app\.run)\([^)]*\bport\s*=\s*\d+/.exec(text);
          // A start command elsewhere (Dockerfile, Procfile) usually replaces app.run for real hosting.
          if (m && !/PORT/.test(text) && !(await hasStartCommand(ctx.ws, svc.service.path)))
            out.push({
              message: `${file} always starts on a fixed port.`,
              file,
              line: lineAt(text, m.index),
              service: svc.name,
              fixable: false,
            });
          continue;
        }
        if (!text.includes('.listen(') || /env\.PORT|env\[['"]PORT/.test(text)) continue;
        const ast = await astOf(ctx.ws, file);
        const port = ast && fixedPort(ast);
        if (port)
          out.push({
            message: `${file} always listens on port ${port.value}.`,
            file,
            line: lineAt(text, port.start),
            service: svc.name,
            fixable: true,
          });
      }
    }
    return out;
  },
  async applyFix(ctx, finding) {
    if (!finding.file) return [];
    const before = await ctx.ws.read(finding.file);
    const ast = await astOf(ctx.ws, finding.file);
    const port = ast && fixedPort(ast);
    if (!before || !port) return [];
    const after = `${before.slice(0, port.start)}Number(process.env.PORT) || ${port.value}${before.slice(port.end)}`;
    return [{ path: finding.file, before, after }];
  },
};

async function hasStartCommand(
  ws: { read(p: string): Promise<string | null> },
  dir: string,
): Promise<boolean> {
  for (const f of ['Dockerfile', 'Procfile'])
    if (/uvicorn|gunicorn|hypercorn/.test((await ws.read(joinRel(dir, f))) ?? '')) return true;
  return false;
}

export const envNotInBrowser: Rule = {
  id: 'ACE-CFG-006',
  pillar: 'configuration',
  severity: 'medium',
  title: 'Browser code reads a setting it can never see',
  why: 'Settings are copied into browser code when the app is built, and only if the name has the public prefix. Without it the value is always empty in the browser, so the feature silently breaks after launch.',
  howToFix:
    'If the value may be public, rename it (NEXT_PUBLIC_… for Next.js; VITE_… read through import.meta.env for Vite). If it is secret, use it only in server code.',
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      const { stack, path } = svc.service;
      if (stack !== 'nextjs' && stack !== 'vite-static') continue;
      const files = ctx.filesOf(svc);
      // `define` (Vite) and `env` (Next.js) can make any name available.
      const configs = files.filter((f) => /(^|\/)(vite|next)\.config\.[^/]+$/.test(f));
      const texts = await Promise.all(configs.map((f) => ctx.ws.read(f)));
      if (texts.some((t) => /process\.env|\bdefine\s*:|\benv\s*:|EnvironmentPlugin/.test(t ?? '')))
        continue;
      const names = new Map<string, { file: string; line: number }>();
      for (const file of files) {
        if (!production(file)) continue;
        const text = (await ctx.ws.read(file)) ?? '';
        const browser =
          stack === 'nextjs' ? hasUseClient(text) : file.startsWith(joinRel(path, 'src/'));
        if (!browser || /(^|\/)(server|api)\//.test(file)) continue;
        const code = stripJsComments(text);
        for (const m of code.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) {
          const name = m[1] ?? '';
          if (BUILTIN_ENV.has(name) || (stack === 'nextjs' && isPublicEnvName(name))) continue;
          if (!names.has(name)) names.set(name, { file, line: lineAt(code, m.index) });
        }
      }
      const [first] = names.values();
      if (first)
        out.push({
          message: `Browser code in "${svc.name}" reads settings that are always empty there: ${[...names.keys()].join(', ')}.`,
          ...first,
          service: svc.name,
        });
    }
    return out;
  },
};

export const noMigrations: Rule = {
  id: 'ACE-REL-002',
  pillar: 'reliability',
  severity: 'high',
  title: 'Database changes are not recorded',
  why: 'Without migration files nobody can see or repeat how the database reached its current shape. The next change to a live database can fail halfway or delete a column with real data in it.',
  howToFix:
    'Create migrations with your tool and commit them: "prisma migrate dev", "drizzle-kit generate", or Alembic for SQLAlchemy. Run them as part of the deploy instead of db push, sync or create_all.',
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    const { ws } = ctx;
    const sqlMigrations = ws.files.some((f) =>
      /(^|\/)(migrations?|drizzle|versions)\/.*\.(sql|py|[jt]s)$/.test(f),
    );
    if (sqlMigrations) return out;
    const prisma = ws.files.find((f) => f.endsWith('schema.prisma') && !isTestOrExample(f)) ?? '';
    for (const svc of ctx.app.services) {
      const deps = depsOf(svc.pkg);
      const files = ctx.filesOf(svc);
      if ('@prisma/client' in deps || prisma) {
        const file = prisma || files.find((f) => f.endsWith('package.json'));
        const text = prisma ? ((await ws.read(prisma)) ?? '') : '';
        if (
          prisma &&
          !/provider\s*=\s*["']mongodb["']/.test(text) &&
          /^\s*model\s+\w+/m.test(text)
        ) {
          out.push({ message: `Prisma models in ${file} have no migrations folder.`, file });
          break;
        }
      }
      for (const file of files.filter(production)) {
        const text = (await ws.read(file)) ?? '';
        const m = file.endsWith('.py')
          ? /\bmetadata\.create_all\(/.exec(text)
          : (/\bsequelize\.sync\(|\bsynchronize\s*:\s*true/.exec(text) ??
            /\b(?:pgTable|mysqlTable)\(/.exec(text));
        if (!m) continue;
        out.push({
          message: `${file} defines or creates database tables, but there are no migration files.`,
          file,
          line: lineAt(text, m.index),
          service: svc.name,
        });
        break;
      }
    }
    return out;
  },
};

export const noErrorHandler: Rule = {
  id: 'ACE-REL-003',
  pillar: 'reliability',
  severity: 'medium',
  title: 'One failed request can hang or crash the server',
  why: 'In Express 4, an error inside an async route is not caught. The visitor waits forever, and Node.js can stop the whole server, so everybody is offline.',
  howToFix:
    'Upgrade to Express 5, which passes these errors on, or wrap async routes in try/catch. Also add an error handler after all routes: app.use((err, req, res, next) => res.status(500).json({ error: "Something went wrong" })).',
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      const deps = depsOf(svc.pkg);
      const version = /(\d+)/.exec(String(deps.express ?? ''))?.[1];
      if (version !== '4' && version !== '3') continue;
      if ('express-async-errors' in deps || 'express-async-handler' in deps) continue;
      let first: { file: string; at: number } | undefined;
      let count = 0;
      for (const file of ctx.filesOf(svc).filter(production)) {
        const ast = await astOf(ctx.ws, file);
        if (!ast) continue;
        walk(ast, (n, parents) => {
          if (!isFunction(n) || !n.async || !isExpressHandler(n)) return;
          // asyncHandler(async (req, res) => …) already passes errors on.
          const parent = parents.at(-1);
          const route = parent && isCall(parent) ? dotted(child(parent, 'callee')) : '';
          if (route && !/\.(?:get|post|put|patch|delete|all|use)$/.test(route)) return;
          if (!awaitsOutsideTry(n)) return;
          count++;
          first ??= { file, at: n.start };
        });
      }
      if (first)
        out.push({
          message: `${count} async route(s) in "${svc.name}" have no error handling.`,
          file: first.file,
          line: lineAt((await ctx.ws.read(first.file)) ?? '', first.at),
          service: svc.name,
        });
    }
    return out;
  },
};

const isExpressHandler = (fn: Node) => {
  const names = children(fn, 'params').map((p) => String(p.name ?? ''));
  return /^_?req(uest)?$/.test(names[0] ?? '') && /^_?res(ponse)?$/.test(names[1] ?? '');
};

function awaitsOutsideTry(fn: Node): boolean {
  let bad = false;
  walk(fn, (n, parents) => {
    if (n !== fn && isFunction(n)) return false;
    if (n.type === 'TryStatement' && child(n, 'handler')) return false;
    if (n.type === 'AwaitExpression' && parents.length) {
      const call = child(n, 'argument');
      if (!/\.catch$/.test(dotted(child(call, 'callee')))) bad = true;
    }
  });
  return bad;
}

export const noGracefulShutdown: Rule = {
  id: 'ACE-REL-004',
  pillar: 'reliability',
  severity: 'low',
  title: 'Server stops without finishing its work',
  why: 'On every deploy the platform sends a stop signal (SIGTERM). A server that ignores it is cut off in the middle of requests, so some visitors see errors each time you release.',
  howToFix:
    "Finish open requests before stopping: process.on('SIGTERM', () => server.close(() => process.exit(0))).",
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      if (svc.service.stack !== 'node') continue;
      let listen: { file: string; line: number } | undefined;
      let handled = false;
      for (const file of ctx.filesOf(svc).filter(production)) {
        const text = (await ctx.ws.read(file)) ?? '';
        if (/SIGTERM|enableShutdownHooks|terminus|close-with-grace/.test(text)) handled = true;
        const at = text.search(/\.listen\(/);
        if (at >= 0) listen ??= { file, line: lineAt(text, at) };
      }
      if (listen && !handled)
        out.push({
          message: `"${svc.name}" does not handle the stop signal.`,
          ...listen,
          service: svc.name,
        });
    }
    return out;
  },
};

export const swallowedErrors: Rule = {
  id: 'ACE-OBS-001',
  pillar: 'observability',
  severity: 'medium',
  title: 'Errors are hidden',
  why: 'An empty catch throws the error away. When something breaks for your users there is no message and no log, so you cannot find out what happened.',
  howToFix:
    'Log the error (console.error or your error tracker) and tell the user something went wrong. If ignoring it is right, write a short comment inside the catch that says why.',
  fix: 'none',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      let count = 0;
      let first: { file: string; line: number } | undefined;
      for (const file of ctx.filesOf(svc).filter(production)) {
        const text = (await ctx.ws.read(file)) ?? '';
        const hits: number[] = [];
        if (file.endsWith('.py')) {
          for (const m of text.matchAll(
            /^[ \t]*except(?:\s+(?:Base)?Exception(?:\s+as\s+\w+)?)?\s*:[ \t]*(?:\n[ \t]*)?pass[ \t]*$/gm,
          ))
            hits.push(m.index);
        } else if (/catch/.test(text)) {
          const ast = await astOf(ctx.ws, file);
          if (ast)
            walk(ast, (n) => {
              const body = n.type === 'CatchClause' ? child(n, 'body') : undefined;
              // Any text between the braces is a comment that explains the choice.
              if (body && /^\{\s*\}$/.test(text.slice(body.start, body.end))) hits.push(n.start);
            });
        }
        count += hits.length;
        if (hits[0] !== undefined) first ??= { file, line: lineAt(text, hits[0]) };
      }
      if (first)
        out.push({
          message: `${count} place(s) in "${svc.name}" throw errors away without a trace.`,
          ...first,
          service: svc.name,
        });
    }
    return out;
  },
};

const TRACKER =
  /sentry|pino|winston|bunyan|datadog|dd-trace|newrelic|bugsnag|rollbar|honeybadger|logtail|axiom|opentelemetry|posthog|highlight|structlog|loguru|logfire|evlog|consola/i;

export const noErrorTracking: Rule = {
  id: 'ACE-OBS-002',
  pillar: 'observability',
  severity: 'low',
  title: 'No error tracking',
  why: 'When your app fails for a visitor, nobody tells you. Error tracking records each failure with the details needed to fix it.',
  howToFix:
    'Add an error tracker (Sentry has a free plan) or at least a structured logger such as pino (Node.js) or structlog (Python).',
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      const { stack, path } = svc.service;
      if (stack === 'vite-static') continue;
      const py = await Promise.all(
        ['requirements.txt', 'pyproject.toml'].map((f) => ctx.ws.read(joinRel(path, f))),
      );
      const used = `${Object.keys(depsOf(svc.pkg)).join(' ')} ${svc.pkg ? '' : py.join(' ')}`;
      if (TRACKER.test(used)) continue;
      // Built-in loggers count: Fastify's logger option and Python's logging module.
      let builtIn = false;
      for (const file of ctx.filesOf(svc).filter(production)) {
        const text = (await ctx.ws.read(file)) ?? '';
        if (/logger\s*:\s*(?:true|\{)|logging\.getLogger|new Logger\(/.test(text)) {
          builtIn = true;
          break;
        }
      }
      if (!builtIn)
        out.push({
          message: `"${svc.name}" has no error tracker or structured logger.`,
          service: svc.name,
        });
    }
    return out;
  },
};

export const llmWithoutLimit: Rule = {
  id: 'ACE-CST-001',
  pillar: 'cost',
  severity: 'medium',
  title: 'AI calls without an output limit',
  why: 'You pay for every word the AI writes. Without a maximum, one strange request can produce a very long and expensive answer, and many of them can produce a surprise bill.',
  howToFix:
    'Set a limit on each call (max_completion_tokens, max_output_tokens or maxOutputTokens, depending on the library), and a monthly spending limit at your AI provider.',
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      let count = 0;
      let first: { file: string; line: number } | undefined;
      for (const file of ctx.filesOf(svc).filter(production)) {
        const text = (await ctx.ws.read(file)) ?? '';
        const hits: number[] = [];
        if (file.endsWith('.py')) {
          for (const m of text.matchAll(PY_LLM)) {
            if (/messages\.create/.test(m[0])) continue;
            const call = pyCall(text, m.index + m[0].length - 1);
            if (!/max_\w*tokens|\*\*\w+|config\s*=\s*\w+\s*[,)]/.test(call)) hits.push(m.index);
          }
        } else {
          const ast = await astOf(ctx.ws, file);
          if (ast)
            walk(ast, (n) => {
              if (isLlmCall(n) && lacksTokenLimit(n)) hits.push(n.start);
            });
        }
        count += hits.length;
        if (hits[0] !== undefined) first ??= { file, line: lineAt(text, hits[0]) };
      }
      if (first)
        out.push({
          message: `${count} AI call(s) in "${svc.name}" have no output limit.`,
          ...first,
          service: svc.name,
        });
    }
    return out;
  },
};

export const endlessCalls: Rule = {
  id: 'ACE-CST-002',
  pillar: 'cost',
  severity: 'medium',
  title: 'Requests that repeat without end',
  why: 'This code can send request after request without stopping. It slows your app, can hit the limits of the services you use, and can create a large bill.',
  howToFix:
    'React: give useEffect a dependency list, for example useEffect(() => { … }, []). Loops and timers: stop after a fixed number of tries and wait longer between them.',
  fix: 'none',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      for (const file of ctx.filesOf(svc).filter(production)) {
        const text = (await ctx.ws.read(file)) ?? '';
        if (!/useEffect|setInterval|while|for\s*\(\s*;/.test(text)) continue;
        const ast = await astOf(ctx.ws, file);
        if (!ast) continue;
        let hit: { at: number; what: string } | undefined;
        walk(ast, (n) => {
          if (hit) return false;
          const name = isCall(n) ? dotted(child(n, 'callee')) : '';
          const args = children(n, 'arguments');
          if (/^(?:React\.)?useEffect$/.test(name) && args.length === 1) {
            // Only a loop when the effect both sends a request and changes state.
            const body = text.slice(n.start, n.end);
            if (/\b(?:fetch|axios(?:\.\w+)?)\s*\(/.test(body) && /\bset[A-Z]\w*\b/.test(body))
              hit = {
                at: n.start,
                what: 'An effect without a dependency list sends a request on every render',
              };
          } else if (name === 'setInterval' && args[0] && containsLlm(args[0]))
            hit = { at: n.start, what: 'A timer keeps calling a paid AI service' };
          else if (isEndlessLoop(n) && containsLlm(n) && !leavesLoop(n))
            hit = { at: n.start, what: 'An endless loop calls a paid AI service' };
        });
        if (hit)
          out.push({
            message: `${hit.what} in ${file}.`,
            file,
            line: lineAt(text, hit.at),
            service: svc.name,
          });
      }
    }
    return out;
  },
};

const isEndlessLoop = (n: Node) =>
  (n.type === 'WhileStatement' && child(n, 'test')?.value === true) ||
  (n.type === 'ForStatement' && !child(n, 'test'));
function some(node: Node, test: (n: Node) => boolean): boolean {
  let yes = false;
  walk(node, (n) => {
    if (yes) return false;
    if (test(n)) yes = true;
  });
  return yes;
}
const containsLlm = (n: Node) => some(n, isLlmCall);
const leavesLoop = (n: Node) =>
  some(n, (x) => ['BreakStatement', 'ReturnStatement', 'ThrowStatement'].includes(x.type));
