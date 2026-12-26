import { posix } from 'node:path';
import { astOf, child, children, dotted, isCall, isFunction, type Node, walk } from '../ast.js';
import type { DetectedService } from '../detect.js';
import { asRecord } from '../detect.js';
import { isCode, isTestOrExample, isToolingConfig, lineAt, stripJsComments } from '../source.js';
import { isLlmCall, PY_LLM } from './llm.js';
import type { RawFinding, Rule, RuleContext } from './types.js';

const production = (f: string) => isCode(f) && !isTestOrExample(f) && !isToolingConfig(f);
const isServer = (s: DetectedService) => s.service.stack !== 'vite-static';

const stripSql = (t: string) =>
  t
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/--[^\n]*/g, (m) => ' '.repeat(m.length));
const SQL_NAME = String.raw`(?:"?(\w+)"?\s*\.\s*)?"?(\w+)"?`;

export const supabaseOpenTables: Rule = {
  id: 'ACE-SEC-004',
  pillar: 'security',
  severity: 'critical',
  title: 'Supabase table open to everyone',
  why: 'Supabase puts your database directly on the internet. Row Level Security (RLS) is the lock on each table. Without it, or with a rule that always says yes, anyone with the public key from your website can read, change or delete the data.',
  howToFix:
    'For each table run "ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;" and add policies that compare the row with the signed-in user, for example USING (auth.uid() = user_id). Never use USING (true) for update, delete or all.',
  fix: 'guided',
  async check({ ws }) {
    // Only Supabase exposes tables to browsers; plain Postgres does not.
    const files = ws.files.filter((f) => /(^|\/)supabase\/.*\.sql$/.test(f)).sort();
    const created = new Map<string, { file: string; line: number }>();
    const policies = new Map<string, { file: string; line: number; table: string }>();
    let dynamic = false;
    for (const file of files) {
      const text = stripSql((await ws.read(file)) ?? '');
      // RLS switched on in a loop over all tables cannot be matched to names.
      if (/execute[\s\S]{0,120}enable\s+row\s+level\s+security/i.test(text)) dynamic = true;
      const statements = new RegExp(
        String.raw`create\s+table\s+(?:if\s+not\s+exists\s+)?${SQL_NAME}|drop\s+table\s+(?:if\s+exists\s+)?${SQL_NAME}|alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${SQL_NAME}\s+(enable|disable)\s+row\s+level\s+security`,
        'gi',
      );
      for (const m of text.matchAll(statements)) {
        const line = lineAt(text, m.index);
        if (m[2]) {
          if ((m[1] ?? 'public').toLowerCase() === 'public')
            created.set(m[2].toLowerCase(), { file, line });
        } else if (m[4]) created.delete(m[4].toLowerCase());
        else if (m[6] && m[7]?.toLowerCase() === 'enable') created.delete(m[6].toLowerCase());
        else if (m[6]) created.set(m[6].toLowerCase(), { file, line });
      }
      const policy = new RegExp(
        String.raw`(create|drop)\s+policy\s+(?:if\s+exists\s+)?("[^"]+"|\w+)\s+on\s+${SQL_NAME}([^;]*)`,
        'gi',
      );
      for (const m of text.matchAll(policy)) {
        const key = `${m[2]}:${m[4]}`.toLowerCase();
        if (m[1]?.toLowerCase() === 'drop') {
          policies.delete(key);
          continue;
        }
        const body = m[5] ?? '';
        const command = /\bfor\s+(\w+)/i.exec(body)?.[1]?.toLowerCase() ?? 'all';
        const role = /\bto\s+([\w,\s"]+?)(?=\s+(?:using|with)\b|$)/i.exec(body)?.[1] ?? 'public';
        const open = /using\s*\(\s*\(?\s*true\s*\)?\s*\)/i.test(body);
        const onlyServer = !/\b(public|anon|authenticated)\b/i.test(role);
        // Policies named after the service role but without TO still apply to everybody.
        if (open && !onlyServer && ['all', 'update', 'delete'].includes(command))
          policies.set(key, { file, line: lineAt(text, m.index), table: m[4] ?? '' });
      }
    }
    const out: RawFinding[] = [];
    const add = (
      items: { file: string; line: number; name: string }[],
      say: (names: string[]) => string,
    ) => {
      const byFile = new Map<string, { line: number; names: string[] }>();
      for (const i of items) {
        const e = byFile.get(i.file) ?? { line: i.line, names: [] };
        if (!e.names.includes(i.name)) e.names.push(i.name);
        byFile.set(i.file, e);
      }
      for (const [file, e] of byFile) out.push({ message: say(e.names), file, line: e.line });
    };
    if (!dynamic)
      add(
        [...created].map(([name, at]) => ({ name, ...at })),
        (n) => `Row Level Security is never enabled for: ${n.join(', ')}.`,
      );
    add(
      [...policies.values()].map((p) => ({ name: p.table, file: p.file, line: p.line })),
      (n) => `A policy with USING (true) lets anyone change or delete rows in: ${n.join(', ')}.`,
    );
    return out;
  },
};

export const firebaseOpenRules: Rule = {
  id: 'ACE-SEC-005',
  pillar: 'security',
  severity: 'critical',
  title: 'Firebase rules let anyone write',
  why: 'Firebase rules are the only lock on your database and files. With open rules, anyone on the internet can change or delete all of it, or fill it with their own data at your cost.',
  howToFix:
    'Allow writes only for the signed-in owner, for example "allow write: if request.auth != null && request.auth.uid == userId;". Test the rules in the Firebase console before publishing them.',
  fix: 'guided',
  async check({ ws }) {
    const out: RawFinding[] = [];
    for (const file of ws.files) {
      if (/(^|\/)(firestore|storage)\.rules$/.test(file)) {
        const text = stripJsComments((await ws.read(file)) ?? '');
        for (const m of text.matchAll(/\ballow\s+([\w,\s]+?)\s*(?::\s*if\s+([^;]+))?;/g)) {
          if (!/\b(write|create|update|delete)\b/.test(m[1] ?? '')) continue;
          const rule = (m[2] ?? 'true').trim();
          const testMode = /^request\.time\s*<\s*timestamp\.date\([^)]*\)$/.test(rule);
          if (rule !== 'true' && !testMode) continue;
          out.push({
            message: testMode
              ? `${file} is still in Firebase test mode: anyone can write until the date in the rule.`
              : `${file} lets anyone write.`,
            file,
            line: lineAt(text, m.index),
          });
          break;
        }
      } else if (/(^|\/)database\.rules\.json$/.test(file)) {
        const text = (await ws.read(file)) ?? '';
        const m = /"\.write"\s*:\s*(?:true|"true")/.exec(text);
        if (m)
          out.push({ message: `${file} lets anyone write.`, file, line: lineAt(text, m.index) });
      }
    }
    return out;
  },
};

/** Any sign that the caller is checked. Deliberately broad: a missed problem beats a false alarm. */
const AUTH =
  /auth(?!ors?\b|or[_A-Z])|session|getUser|currentUser|current_user|jwt|token|verif|signature|secret|clerk|permission|api_?key|require(?:User|Admin|Login)|protect|guard|isAdmin|x-user/i;
/** Endpoints that are public on purpose. */
const PUBLIC_ROUTE =
  /login|log-in|signin|sign-in|signup|sign-up|register|logout|webhook|contact|newsletter|subscribe|waitlist|feedback|health|callback|cron|track|analytics|seed|demo/i;
const SQL_WRITE = /\b(?:insert\s+into|update\s+[\w"]+\s+set|delete\s+from)\b/i;
const ORM_WRITE =
  /\.(?:insert|insertOne|insertMany|updateOne|updateMany|deleteOne|deleteMany|upsert|findByIdAndUpdate|findByIdAndDelete|findOneAndUpdate|findOneAndDelete)$/;
const PRISMA_WRITE =
  /(?:prisma|db)\.\w+\.(?:create|createMany|update|updateMany|delete|deleteMany|upsert)$/;

const MODEL_WRITE =
  /^(?:db|tx|database)\.(?:insert|update|delete)$|^[A-Z]\w*\.(?:create|update|destroy)$|\.save$/;

function writesData(node: Node, text: string): boolean {
  let found = false;
  walk(node, (n) => {
    if (found) return false;
    if (isCall(n)) {
      const name = dotted(child(n, 'callee'));
      if (ORM_WRITE.test(name) || PRISMA_WRITE.test(name) || MODEL_WRITE.test(name)) found = true;
      else if (/\.(?:query|execute|run|prepare)$/.test(name))
        found = SQL_WRITE.test(text.slice(n.start, n.end));
    }
    return !found;
  });
  return found;
}

/** Supabase calls made with the visitor's own key are protected by RLS (ACE-SEC-004). */
const usesRls = (text: string) => /supabase/i.test(text) && !/service_?role|admin/i.test(text);

export const unauthenticatedWrite: Rule = {
  id: 'ACE-SEC-006',
  pillar: 'security',
  severity: 'high',
  title: 'API changes data without checking who is calling',
  why: 'API addresses are easy to find in the browser. If a route saves or deletes data without checking the caller, anyone can change or destroy your data with one request.',
  howToFix:
    'At the start of the route, check that the caller is signed in and allowed to change this record; answer 401 or 403 if not. If the route is public on purpose, add "// ace-ignore ACE-SEC-006 <reason>" above it.',
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services.filter(isServer)) {
      const files = ctx.filesOf(svc).filter(production);
      // One central check (middleware, app.use) can protect every route.
      let central = false;
      for (const f of files) {
        // app.use('/auth', authRoutes) adds the login pages; it protects nothing.
        const text = stripJsComments((await ctx.ws.read(f)) ?? '').replace(
          /(['"`])[^'"`\n]*\1|\b\w*Route(?:s|r)?\b/g,
          "''",
        );
        if (/(^|\/)(middleware|proxy)\.[jt]s$/.test(f) && AUTH.test(text)) central = true;
        if (
          /\.(?:use|addHook|register)\([^)]{0,200}(?:auth|protect|guard|verify|session|jwt)/i.test(
            text,
          )
        )
          central = true;
        if (/dependencies\s*=\s*\[\s*Depends\([^)]*(?:auth|user|verify|key)/i.test(text))
          central = true;
      }
      if (central) continue;
      for (const file of files) {
        if (PUBLIC_ROUTE.test(file)) continue;
        const text = (await ctx.ws.read(file)) ?? '';
        const hit = file.endsWith('.py')
          ? pythonWrite(text)
          : await scriptWrite(ctx, file, text, svc.service.stack === 'nextjs');
        if (hit)
          out.push({
            message: `${hit.route} in ${file} changes data, and nothing checks who is calling.`,
            file,
            line: lineAt(text, hit.at),
            service: svc.name,
          });
      }
    }
    return out;
  },
};

async function scriptWrite(
  ctx: RuleContext,
  file: string,
  text: string,
  next: boolean,
): Promise<{ route: string; at: number } | null> {
  if (AUTH.test(stripJsComments(text)) || usesRls(text)) return null;
  const ast = await astOf(ctx.ws, file);
  if (!ast) return null;
  if (next) {
    if (/(^|\/)app\/.*\/route\.[jt]sx?$/.test(file)) {
      for (const n of children(ast, 'body')) {
        const decl = child(n, 'declaration');
        const fn = isFunction(decl) ? decl : undefined;
        const name = String(child(fn, 'id')?.name ?? '');
        if (fn && /^(POST|PUT|PATCH|DELETE)$/.test(name) && writesData(fn, text))
          return { route: name, at: n.start };
      }
    } else if (/(^|\/)pages\/api\//.test(file) && writesData(ast, text)) {
      const at = text.search(/export\s+default/);
      return { route: 'The handler', at: Math.max(at, 0) };
    }
    return null;
  }
  const routes: { method: string; path: string; at: number; handler: Node }[] = [];
  walk(ast, (n) => {
    if (!isCall(n)) return;
    const m =
      /(?:^|\.)(?:app|router|server|api|\w*[rR]outer|\w*Routes)\.(post|put|patch|delete)$/.exec(
        dotted(child(n, 'callee')),
      );
    const args = children(n, 'arguments');
    const path = String(args[0]?.value ?? '');
    // More than one handler means some middleware runs first; it may be the check.
    if (m && args[1] && args.length === 2 && path.startsWith('/') && !PUBLIC_ROUTE.test(path))
      routes.push({ method: m[1]?.toUpperCase() ?? '', path, at: n.start, handler: args[1] });
  });
  for (const r of routes) {
    const fn = await findHandler(ctx, file, text, ast, r.handler);
    if (!fn || PUBLIC_ROUTE.test(fn.name)) continue;
    const body = fn.text.slice(fn.node.start, fn.node.end);
    if (!AUTH.test(stripJsComments(body)) && !usesRls(fn.text) && writesData(fn.node, fn.text))
      return { route: `${r.method} ${r.path}`, at: r.at };
  }
  return null;
}

interface Handler {
  name: string;
  node: Node;
  text: string;
}

/** The function behind a route: written in place, in the same file, or imported from a controller. */
async function findHandler(
  ctx: RuleContext,
  file: string,
  text: string,
  ast: Node,
  handler: Node,
): Promise<Handler | null> {
  if (isFunction(handler)) return { name: '', node: handler, text };
  const [first = '', second] = dotted(handler).split('.');
  const name = second ?? first;
  if (!first) return null;
  const local = second ? null : declared(ast, name);
  if (local) return { name, node: local, text };
  const target = resolveImport(ctx, file, importSource(ast, first));
  const other = target ? await astOf(ctx.ws, target) : null;
  const node = other && declared(other, name);
  return node && target ? { name, node, text: (await ctx.ws.read(target)) ?? '' } : null;
}

function declared(ast: Node, name: string): Node | null {
  let found: Node | null = null;
  walk(ast, (n) => {
    if (found) return false;
    if (n.type === 'FunctionDeclaration' && child(n, 'id')?.name === name) found = n;
    else if (n.type === 'ClassMethod' && child(n, 'key')?.name === name) found = n;
    else if (n.type === 'VariableDeclarator' && child(n, 'id')?.name === name) {
      const init = child(n, 'init');
      // `const { save } = require(…)` and plain values are not handlers.
      if (
        init &&
        (isFunction(init) || (isCall(init) && dotted(child(init, 'callee')) !== 'require'))
      )
        found = init;
    } else if (
      n.type === 'AssignmentExpression' &&
      dotted(child(n, 'left')).endsWith(`exports.${name}`)
    )
      found = child(n, 'right') ?? null;
  });
  return found;
}

function importSource(ast: Node, local: string): string | null {
  let source: string | null = null;
  walk(ast, (n) => {
    if (source) return false;
    if (n.type === 'ImportDeclaration') {
      if (children(n, 'specifiers').some((s) => child(s, 'local')?.name === local))
        source = String(child(n, 'source')?.value ?? '');
    } else if (n.type === 'VariableDeclarator') {
      const init = child(n, 'init');
      if (!init || !isCall(init) || dotted(child(init, 'callee')) !== 'require') return;
      const id = child(n, 'id');
      if (
        id?.name === local ||
        children(id, 'properties').some((p) => child(p, 'value')?.name === local)
      )
        source = String(children(init, 'arguments')[0]?.value ?? '');
    }
  });
  return source;
}

function resolveImport(ctx: RuleContext, from: string, source: string | null): string | null {
  if (!source?.startsWith('.')) return null;
  const base = posix.join(posix.dirname(from), source);
  const stem = base.replace(/\.[cm]?js$/, '');
  return (
    [base, `${stem}.ts`, `${stem}.js`, `${stem}/index.ts`, `${stem}/index.js`].find((p) =>
      ctx.ws.has(p),
    ) ?? null
  );
}

const PY_DB = /(?:get_|Get)?\w*(?:db|database|conn|connection|[sS]ession\w*)$/;

function pythonWrite(text: string): { route: string; at: number } | null {
  if (/APIRouter\([^)]*dependencies\s*=/.test(text)) return null;
  const route =
    /^@\w+\.(post|put|patch|delete)\(\s*["']([^"']*)["'][\s\S]*?^(?:async\s+)?def\s+(\w+)[\s\S]*?(?=^[@\w]|(?![\s\S]))/gm;
  for (const m of text.matchAll(route)) {
    if (PUBLIC_ROUTE.test(m[2] ?? '') || PUBLIC_ROUTE.test(m[3] ?? '')) continue;
    const deps = [...m[0].matchAll(/(?:Depends|Security)\(\s*([\w.]*)/g)].map((d) => d[1] ?? '');
    // Any dependency besides the database may be the check.
    if (deps.some((d) => !PY_DB.test(d))) continue;
    // "session" is the database session here.
    const body = m[0].replace(/#[^\n]*/g, '').replace(/\w*session\w*/gi, '');
    if (AUTH.test(body)) continue;
    if (
      deps.length > 0 ||
      /\.commit\(|\.(?:insert_one|update_one|delete_one)\(/.test(m[0]) ||
      SQL_WRITE.test(m[0])
    )
      return { route: `${m[1]?.toUpperCase()} ${m[2] || '/'}`, at: m.index };
  }
  return null;
}

const LIMITER = /rate.?limit|ratelimit|slowapi|throttl|arcjet|limiter/i;

export const noRateLimit: Rule = {
  id: 'ACE-SEC-010',
  pillar: 'security',
  severity: 'medium',
  title: 'No limit on expensive or login requests',
  why: 'Anyone can call these routes thousands of times a minute. For AI routes you pay for every call; for login routes attackers can keep guessing passwords.',
  howToFix:
    'Add a rate limit per user or IP address, for example @upstash/ratelimit (Next.js), express-rate-limit (Express) or slowapi (FastAPI). Also set a monthly spending limit at your AI provider.',
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services.filter(isServer)) {
      const files = ctx.filesOf(svc).filter(production);
      const deps = Object.keys(asRecord(svc.pkg?.dependencies)).join(' ');
      if (LIMITER.test(deps)) continue;
      let limited = false;
      let first: RawFinding | undefined;
      for (const file of files) {
        const text = (await ctx.ws.read(file)) ?? '';
        if (LIMITER.test(text)) {
          limited = true;
          break;
        }
        if (first) continue;
        let at = -1;
        let kind = 'calls a paid AI service';
        if (file.endsWith('.py')) {
          if (!/@\w+\.(?:get|post)\(/.test(text)) continue;
          PY_LLM.lastIndex = 0;
          at = PY_LLM.exec(text)?.index ?? -1;
        } else if (/(^|\/)(api|routes?|server|controllers?)(\/|\.)|route\.[jt]s$/.test(file)) {
          const ast = await astOf(ctx.ws, file);
          if (ast)
            walk(ast, (n) => {
              if (at >= 0) return false;
              if (isLlmCall(n)) at = n.start;
              else if (isCall(n) && /^bcrypt(?:js)?\.compare$/.test(dotted(child(n, 'callee')))) {
                at = n.start;
                kind = 'checks passwords';
              }
            });
        }
        if (at >= 0)
          first = {
            message: `"${svc.name}" ${kind} in ${file}, and nothing limits how often it can be called.`,
            file,
            line: lineAt(text, at),
            service: svc.name,
          };
      }
      if (!limited && first) out.push(first);
    }
    return out;
  },
};
