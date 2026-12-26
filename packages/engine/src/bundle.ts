import type { Dirent } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { DetectedService } from './detect.js';
import { isPublicEnvName, isSecretEnvName } from './env.js';
import type { RawFinding } from './rules/types.js';
import { SECRET_PATTERNS } from './secrets.js';
import { mask } from './source.js';
import { joinRel, type Workspace } from './workspace.js';

const OUTPUT: Partial<Record<string, string[]>> = {
  nextjs: ['.next/static', 'out'],
  'vite-static': ['dist', 'build'],
};
const MAX_FILE = 10_000_000;
const MAX_FILES = 3_000;

/** Looks for secrets in the files a finished build would send to every visitor. */
export async function secretsInBuild(ws: Workspace, svc: DetectedService): Promise<RawFinding[]> {
  const { path, stack } = svc.service;
  const files: string[] = [];
  for (const dir of OUTPUT[stack] ?? []) await list(ws.root, joinRel(path, dir), files);
  if (files.length === 0) return [];
  const values = await secretValues(ws, path);
  const out: RawFinding[] = [];
  const seen = new Set<string>();
  const add = (what: string, value: string, file: string) => {
    if (seen.has(value)) return;
    seen.add(value);
    out.push({
      message: `${what} is inside the built website file ${file}, which every visitor downloads.`,
      file,
      service: svc.name,
      evidence: mask(value),
    });
  };
  for (const file of files) {
    const text = await readFile(join(ws.root, file), 'utf8').catch(() => '');
    for (const [name, value] of values)
      if (text.includes(value)) add(`The value of ${name}`, value, file);
    for (const p of SECRET_PATTERNS) {
      for (const m of text.matchAll(new RegExp(p.re.source, p.re.flags))) {
        const end = m.index + m[0].length;
        if (p.accept && !p.accept(m[0], text.slice(end, end + 120))) continue;
        if (/\$\{|example|placeholder|your[_-]|x{5,}|user:pass/i.test(m[0])) continue;
        add(p.label, m[0], file);
      }
    }
  }
  return out;
}

/** Private values from local .env files. They stay in memory and are only shown masked. */
async function secretValues(ws: Workspace, path: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const dir of new Set([path, '.'])) {
    for (const name of ['.env', '.env.local', '.env.production', '.env.production.local']) {
      for (const line of ((await ws.read(joinRel(dir, name))) ?? '').split(/\r?\n/)) {
        const m = /^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=\s*(["']?)(.+?)\2\s*$/.exec(line);
        if (!m?.[1] || !m[3] || m[3].length < 16) continue;
        if (isSecretEnvName(m[1]) && !isPublicEnvName(m[1])) found.set(m[1], m[3]);
      }
    }
  }
  return found;
}

async function list(root: string, dir: string, out: string[]): Promise<void> {
  const entries: Dirent[] = await readdir(join(root, dir), { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (out.length >= MAX_FILES) return;
    const path = `${dir}/${e.name}`;
    if (e.isDirectory()) await list(root, path, out);
    else if (e.isFile() && /\.(?:[cm]?js|html|map|json)$/.test(e.name)) {
      const size = (await stat(join(root, path)).catch(() => null))?.size ?? MAX_FILE;
      if (size < MAX_FILE) out.push(path);
    }
  }
}
