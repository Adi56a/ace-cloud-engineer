import { isCode, isToolingConfig, lineAt } from './source.js';
import type { Workspace } from './workspace.js';

export interface EnvUsage {
  name: string;
  file: string;
  line: number;
}

const PATTERNS: RegExp[] = [
  /process\.env\.([A-Z_][A-Z0-9_]*)/g,
  /process\.env\[\s*['"]([A-Z_][A-Z0-9_]*)['"]\s*\]/g,
  /import\.meta\.env\.([A-Z_][A-Z0-9_]*)/g,
  /Deno\.env\.get\(\s*['"]([A-Z_][A-Z0-9_]*)['"]/g,
  /os\.environ\[\s*['"]([A-Z_][A-Z0-9_]*)['"]\s*\]/g,
  /os\.environ\.get\(\s*['"]([A-Z_][A-Z0-9_]*)['"]/g,
  /os\.getenv\(\s*['"]([A-Z_][A-Z0-9_]*)['"]/g,
];

/** Variables provided by platforms/tooling that users never need to set. */
export const BUILTIN_ENV = new Set([
  'NODE_ENV',
  'PORT',
  'HOST',
  'HOSTNAME',
  'CI',
  'PWD',
  'HOME',
  'PATH',
  'TZ',
  'MODE',
  'DEV',
  'PROD',
  'SSR',
  'BASE_URL',
  'NEXT_RUNTIME',
  'VERCEL',
  'VERCEL_URL',
  'VERCEL_ENV',
  'npm_package_version',
]);

const PUBLIC_PREFIXES = [
  'NEXT_PUBLIC_',
  'VITE_',
  'REACT_APP_',
  'PUBLIC_',
  'EXPO_PUBLIC_',
  'NUXT_PUBLIC_',
];

export function isPublicEnvName(name: string): boolean {
  return PUBLIC_PREFIXES.some((p) => name.startsWith(p));
}

/** Names that strongly suggest the value is a secret. */
export function isSecretEnvName(name: string): boolean {
  return /(SECRET|PRIVATE|PASSWORD|PASSWD|TOKEN|SERVICE_ROLE|_KEY$|API_KEY|DATABASE_URL|DB_URL|MONGO(DB)?_URI|REDIS_URL|CREDENTIAL)/.test(
    name,
  );
}

/** Secret-looking names that are actually designed to be public. */
export function isKnownPublicKeyName(name: string): boolean {
  return /(ANON_KEY|PUBLISHABLE_KEY|PUBLIC_KEY|SITE_KEY|MEASUREMENT_ID|FIREBASE_API_KEY|MAPS_API_KEY|POSTHOG_KEY|SENTRY_DSN)/.test(
    name,
  );
}

export async function findEnvUsages(ws: Workspace, files: readonly string[]): Promise<EnvUsage[]> {
  const out: EnvUsage[] = [];
  for (const file of files) {
    if (!isCode(file) || isToolingConfig(file)) continue;
    const text = await ws.read(file);
    if (!text) continue;
    for (const re of PATTERNS) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        const name = m[1];
        if (name) out.push({ name, file, line: lineAt(text, m.index ?? 0) });
      }
    }
  }
  return out;
}

/** Parse names declared in a dotenv-style file (values ignored). */
export function parseEnvNames(text: string): string[] {
  const names: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (m?.[1]) names.push(m[1]);
  }
  return names;
}
