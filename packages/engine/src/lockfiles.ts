import type { Workspace } from './workspace.js';

export interface LockedPackage {
  ecosystem: 'npm' | 'PyPI';
  name: string;
  version: string;
  file: string;
  /** Offset of the package in the lockfile. */
  at: number;
}

const NAME = String.raw`(?:@[\w.~-]+\/)?[\w.~-]+`;
const VERSION = String.raw`\d+\.\d+[\w.+-]*`;

/** Exact versions that will be installed. Development-only packages are left out where marked. */
export async function lockedPackages(ws: Workspace): Promise<LockedPackage[]> {
  const out = new Map<string, LockedPackage>();
  const add = (p: LockedPackage) => {
    const key = `${p.ecosystem}:${p.name}@${p.version}:${p.file}`;
    if (!out.has(key)) out.set(key, p);
  };
  for (const file of ws.files) {
    const base = file.slice(file.lastIndexOf('/') + 1);
    const text = PARSERS[base] ? await ws.read(file) : null;
    if (text) for (const p of PARSERS[base]?.(text) ?? []) add({ ...p, file });
  }
  return [...out.values()];
}

type Parsed = Omit<LockedPackage, 'file'>[];

const PARSERS: Record<string, (text: string) => Parsed> = {
  'package-lock.json': npmLock,
  'npm-shrinkwrap.json': npmLock,
  'pnpm-lock.yaml': (t) =>
    matches(
      t.slice(Math.max(0, t.search(/^packages:/m))),
      new RegExp(`^ {2}['"]?/?(${NAME})@(${VERSION})(?:\\([^\\n]*)?['"]?:`, 'gm'),
      'npm',
      Math.max(0, t.search(/^packages:/m)),
    ),
  'yarn.lock': (t) =>
    matches(
      t,
      new RegExp(
        `^"?(${NAME})@[^\\n]*:\\r?\\n(?: {2}[^\\n]*\\n)*? {2}version:? "?(${VERSION})"?`,
        'gm',
      ),
      'npm',
    ),
  'bun.lock': (t) =>
    matches(t, new RegExp(`^\\s+"[^"]+": \\["(${NAME})@(${VERSION})"`, 'gm'), 'npm'),
  'requirements.txt': (t) =>
    matches(t, /^([A-Za-z0-9._-]+)(?:\[[^\]]*\])?\s*==\s*(\d[\w.+-]*)/gm, 'PyPI'),
  'poetry.lock': pyLock,
  'uv.lock': pyLock,
};

function matches(text: string, re: RegExp, ecosystem: 'npm' | 'PyPI', offset = 0): Parsed {
  return [...text.matchAll(re)].map((m) => ({
    ecosystem,
    name: m[1] ?? '',
    version: m[2] ?? '',
    at: m.index + offset,
  }));
}

function pyLock(text: string): Parsed {
  return matches(text, /^\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = "([^"]+)"/gm, 'PyPI');
}

interface NpmEntry {
  version?: string;
  dev?: boolean;
  link?: boolean;
  dependencies?: Record<string, NpmEntry>;
}

function npmLock(text: string): Parsed {
  let lock: { packages?: Record<string, NpmEntry>; dependencies?: Record<string, NpmEntry> };
  try {
    lock = JSON.parse(text) as typeof lock;
  } catch {
    return [];
  }
  const out: Parsed = [];
  const add = (name: string, key: string, e: NpmEntry) => {
    if (e.dev || e.link || !e.version || !/^\d/.test(e.version)) return;
    out.push({
      ecosystem: 'npm',
      name,
      version: e.version,
      at: Math.max(0, text.indexOf(`"${key}"`)),
    });
  };
  if (lock.packages) {
    for (const [path, e] of Object.entries(lock.packages)) {
      const i = path.lastIndexOf('node_modules/');
      if (i >= 0) add(path.slice(i + 'node_modules/'.length), path, e);
    }
    return out;
  }
  const visit = (deps: Record<string, NpmEntry> | undefined) => {
    for (const [name, e] of Object.entries(deps ?? {})) {
      add(name, name, e);
      visit(e.dependencies);
    }
  };
  visit(lock.dependencies);
  return out;
}
