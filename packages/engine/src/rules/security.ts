import { findEnvUsages, isKnownPublicKeyName, isPublicEnvName, isSecretEnvName } from '../env.js';
import { hasUseClient, isCode, isTestOrExample, lineAt, mask, stripJsComments } from '../source.js';
import type { RawFinding, Rule } from './types.js';

export interface SecretPattern {
  label: string;
  re: RegExp;
}

export const SECRET_PATTERNS: SecretPattern[] = [
  { label: 'AWS access key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  {
    label: 'GitHub token',
    re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}/g,
  },
  { label: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{32,}/g },
  { label: 'OpenAI-style API key', re: /\bsk-(?:proj-|svcacct-)?(?!ant-)[A-Za-z0-9_-]{32,}/g },
  { label: 'Stripe live secret key', re: /\b[rs]k_live_[0-9a-zA-Z]{20,}/g },
  { label: 'Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  {
    label: 'Private key',
    re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY-----/g,
  },
  {
    label: 'Database URL with password',
    re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:'"`@/]+:[^\s@'"`/]{3,}@[^\s'"`]+/g,
  },
];

const PLACEHOLDER =
  /x{5,}|\*{4,}|your[_-]|<[^>]*>|\$\{|example|placeholder|dummy|changeme|replace[_-]?me|redacted/i;
const LOCAL_DB =
  /@(?:localhost|127\.0\.0\.1|0\.0\.0\.0|db|postgres|mysql|mongo|redis)(?::\d+)?[/?]|:(?:password|postgres|pass|secret|root)@/i;

function isScannableForSecrets(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (
    /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lock|poetry\.lock|uv\.lock)$/.test(
      path,
    )
  ) {
    return false;
  }
  return !/\.(example|sample|template)$/.test(name);
}

export const committedSecret: Rule = {
  id: 'ACE-SEC-001',
  pillar: 'security',
  severity: 'critical',
  title: 'Secret stored in the repository',
  why: 'Anyone who can see this code (collaborators, a leaked laptop, or the whole internet if the repo is public) can use this key. Bots scan GitHub for keys within minutes and run up bills or steal data.',
  howToFix:
    '1) Revoke/rotate the key at the provider now. 2) Move it to an environment variable (and your hosting secret store). 3) Remove it from the file; it also stays in git history, so rotation is what really protects you.',
  fix: 'guided',
  async check({ ws }) {
    const out: RawFinding[] = [];
    for (const file of ws.files) {
      if (!isScannableForSecrets(file)) continue;
      const text = await ws.read(file);
      if (!text) continue;
      const seen = new Set<string>();
      for (const { label, re } of SECRET_PATTERNS) {
        re.lastIndex = 0;
        for (const m of text.matchAll(re)) {
          const value = m[0];
          if (PLACEHOLDER.test(value)) continue;
          if (label === 'Database URL with password' && LOCAL_DB.test(value)) continue;
          const line = lineAt(text, m.index ?? 0);
          const key = `${label}:${line}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ message: `${label} found in ${file}.`, file, line, evidence: mask(value) });
        }
      }
    }
    return out;
  },
};

export const publicSecretEnv: Rule = {
  id: 'ACE-SEC-002',
  pillar: 'security',
  severity: 'critical',
  title: 'Server secret exposed to the browser',
  why: 'Variables starting with NEXT_PUBLIC_, VITE_ or REACT_APP_ are copied into the JavaScript every visitor downloads. A secret there is readable by anyone who opens your site.',
  howToFix:
    'Rename the variable without the public prefix, read it only in server code (an API route or server action), and have the browser call that route instead. Rotate the key, because it was already public.',
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      const usages = await findEnvUsages(ctx.ws, ctx.filesOf(svc));
      const seen = new Set<string>();
      for (const u of usages) {
        if (seen.has(u.name)) continue;
        if (!isPublicEnvName(u.name) || !isSecretEnvName(u.name) || isKnownPublicKeyName(u.name)) {
          continue;
        }
        seen.add(u.name);
        out.push({
          message: `${u.name} is a browser-visible variable but its name suggests a secret.`,
          file: u.file,
          line: u.line,
          service: svc.name,
          evidence: u.name,
        });
      }
    }
    return out;
  },
};

const SERVER_ONLY_SDKS = [
  'openai',
  '@anthropic-ai/sdk',
  'stripe',
  'groq-sdk',
  '@google/generative-ai',
  '@google/genai',
  '@mistralai/mistralai',
  'replicate',
  'resend',
  'twilio',
];
const IMPORT_RE = /(?:import\s[^'"`]*?from\s*|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;

export const clientSideSdk: Rule = {
  id: 'ACE-SEC-003',
  pillar: 'security',
  severity: 'critical',
  title: 'Paid API called directly from browser code',
  why: 'Calling AI or payment APIs from the browser means the secret key must be shipped to every visitor. Anyone can copy it and spend your money.',
  howToFix:
    'Move the call to server code (a Next.js route handler/server action or your backend API) that reads the key from an environment variable, and call that endpoint from the browser. Add rate limiting to it.',
  fix: 'guided',
  async check(ctx) {
    const out: RawFinding[] = [];
    for (const svc of ctx.app.services) {
      const { stack } = svc.service;
      if (stack !== 'nextjs' && stack !== 'vite-static') continue;
      for (const file of ctx.filesOf(svc)) {
        if (!isCode(file) || isTestOrExample(file) || file.endsWith('.py')) continue;
        const raw = await ctx.ws.read(file);
        if (!raw) continue;
        const isClient =
          stack === 'vite-static' ? !/(^|\/)(server|api)\//.test(file) : hasUseClient(raw);
        const text = stripJsComments(raw);
        const allowBrowser = /dangerouslyAllowBrowser\s*:\s*true/.exec(text);
        if (allowBrowser) {
          out.push({
            message: `${file} explicitly allows an AI SDK to run in the browser (dangerouslyAllowBrowser).`,
            file,
            line: lineAt(text, allowBrowser.index),
            service: svc.name,
          });
          continue;
        }
        if (!isClient) continue;
        IMPORT_RE.lastIndex = 0;
        for (const m of text.matchAll(IMPORT_RE)) {
          const mod = m[1] ?? '';
          if (SERVER_ONLY_SDKS.includes(mod)) {
            out.push({
              message: `Browser code in ${file} imports the server-only SDK "${mod}".`,
              file,
              line: lineAt(text, m.index ?? 0),
              service: svc.name,
              evidence: mod,
            });
            break;
          }
        }
      }
    }
    return out;
  },
};

export const corsWildcardCredentials: Rule = {
  id: 'ACE-SEC-007',
  pillar: 'security',
  severity: 'high',
  title: 'CORS allows every website with credentials',
  why: 'Allowing any origin together with cookies/credentials lets any website make logged-in requests to your API on behalf of your users.',
  howToFix:
    'List the exact domains allowed to call your API (for example from an ALLOWED_ORIGINS environment variable) instead of "*" or reflecting every origin.',
  fix: 'guided',
  async check({ ws }) {
    const out: RawFinding[] = [];
    for (const file of ws.files) {
      if (!isCode(file) || isTestOrExample(file)) continue;
      const text = await ws.read(file);
      if (!text) continue;
      if (file.endsWith('.py')) {
        const wild = /allow_origins\s*=\s*\[\s*["']\*["']\s*\]/.exec(text);
        if (wild && /allow_credentials\s*=\s*True/.test(text)) {
          out.push({
            message: `FastAPI CORS in ${file} allows "*" with credentials.`,
            file,
            line: lineAt(text, wild.index),
          });
        }
        continue;
      }
      const code = stripJsComments(text);
      const wild = /origin\s*:\s*(?:['"`]\*['"`]|true)/.exec(code);
      if (wild && /credentials\s*:\s*true/.test(code)) {
        out.push({
          message: `CORS in ${file} allows any origin with credentials.`,
          file,
          line: lineAt(code, wild.index),
        });
      }
    }
    return out;
  },
};

const ENV_FILE = /(^|\/)\.env(\.[A-Za-z0-9_-]+)?$/;

export const envNotIgnored: Rule = {
  id: 'ACE-SEC-009',
  pillar: 'security',
  severity: 'high',
  title: '.env file is not ignored by git',
  why: '.env files usually hold passwords and API keys. If git does not ignore them, one "git add ." publishes your secrets.',
  howToFix:
    'Add .env and .env.* to .gitignore (keeping .env.example). If the file was already committed, run "git rm --cached <file>" and rotate the secrets in it.',
  fix: 'auto',
  async check({ ws }) {
    return ws.files
      .filter((f) => ENV_FILE.test(f) && !/\.(example|sample|template)$/.test(f))
      .map((file) => ({ message: `${file} is not covered by .gitignore.`, file, fixable: true }));
  },
  async applyFix({ ws }) {
    const before = await ws.read('.gitignore');
    const block = '\n# Environment files (added by ACE)\n.env\n.env.*\n!.env.example\n';
    if (before?.includes('# Environment files (added by ACE)')) return [];
    const after = before === null ? block.trimStart() : `${before.replace(/\s*$/, '\n')}${block}`;
    return [{ path: '.gitignore', before, after }];
  },
};
