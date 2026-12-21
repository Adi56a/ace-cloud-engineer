import { lstat, readdir, readFile } from 'node:fs/promises';
import { join, posix, relative, sep } from 'node:path';
import ignore, { type Ignore } from 'ignore';

/** Directories never scanned, regardless of .gitignore. */
const ALWAYS_IGNORED = [
  '.git',
  'node_modules',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.turbo',
  '.vercel',
  'dist',
  'build',
  'out',
  'coverage',
  '.venv',
  'venv',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  'target',
];

const MAX_FILE_BYTES = 1_000_000;
const MAX_FILES = 20_000;

const TEXT_EXTENSIONS = new Set([
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.mts',
  '.cts',
  '.vue',
  '.svelte',
  '.astro',
  '.py',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.env',
  '.md',
  '.txt',
  '.html',
  '.css',
  '.sql',
  '.rules',
  '.lock',
  '.cfg',
  '.ini',
  '.sh',
  '.dockerfile',
  '.example',
  '.local',
  '.sample',
]);

/**
 * A read-only view of a project directory. Paths are POSIX-style and relative to the root.
 * Respects the root .gitignore, never follows symlinks, and skips large or binary files.
 */
export interface Workspace {
  readonly root: string;
  readonly files: readonly string[];
  /** Root-level .gitignore matcher (only patterns from the root .gitignore). */
  readonly gitignore: Ignore;
  readonly hasGitignore: boolean;
  has(path: string): boolean;
  read(path: string): Promise<string | null>;
  /** Files whose path starts with `dir/` (or all files when dir is "."). */
  filesUnder(dir: string): string[];
}

export async function loadWorkspace(root: string): Promise<Workspace> {
  const gitignoreText = await readFile(join(root, '.gitignore'), 'utf8').catch(() => null);
  const ig = ignore().add(ALWAYS_IGNORED.map((d) => `${d}/`));
  const gitignore = ignore();
  if (gitignoreText) {
    ig.add(gitignoreText);
    gitignore.add(gitignoreText);
  }
  // .aceignore (gitignore syntax) excludes paths from ACE only, e.g. test fixtures.
  const aceignoreText = await readFile(join(root, '.aceignore'), 'utf8').catch(() => null);
  if (aceignoreText) ig.add(aceignoreText);

  const files: string[] = [];
  await walk(root, root, ig, files);
  files.sort();

  const fileSet = new Set(files);
  const cache = new Map<string, string | null>();

  return {
    root,
    files,
    gitignore,
    hasGitignore: gitignoreText !== null,
    has: (p) => fileSet.has(p),
    async read(p) {
      if (cache.has(p)) return cache.get(p) ?? null;
      let text: string | null = null;
      try {
        text = await readFile(join(root, ...p.split('/')), 'utf8');
      } catch {
        text = null;
      }
      cache.set(p, text);
      return text;
    },
    filesUnder(dir) {
      if (dir === '.' || dir === '') return files;
      const prefix = `${dir}/`;
      return files.filter((f) => f.startsWith(prefix));
    },
  };
}

async function walk(root: string, dir: string, ig: Ignore, out: string[]): Promise<void> {
  if (out.length >= MAX_FILES) return;
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const abs = join(dir, entry.name);
    const rel = relative(root, abs).split(sep).join(posix.sep);
    if (entry.isDirectory()) {
      if (ig.ignores(`${rel}/`)) continue;
      await walk(root, abs, ig, out);
    } else if (entry.isFile()) {
      if (ig.ignores(rel) || !isTextCandidate(entry.name)) continue;
      const st = await lstat(abs).catch(() => null);
      if (!st || st.size > MAX_FILE_BYTES) continue;
      out.push(rel);
      if (out.length >= MAX_FILES) return;
    }
  }
}

function isTextCandidate(name: string): boolean {
  if (name === 'Dockerfile' || name === 'Procfile' || name.startsWith('.env')) return true;
  if (name === '.gitignore' || name === '.nvmrc' || name === '.node-version') return true;
  if (name === '.python-version') return true;
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return false;
  return TEXT_EXTENSIONS.has(name.slice(dot).toLowerCase());
}

/** Directory part of a POSIX relative path ("." for root files). */
export function dirOf(p: string): string {
  const i = p.lastIndexOf('/');
  return i === -1 ? '.' : p.slice(0, i);
}

/** Join POSIX relative paths, treating "." as the root. */
export function joinRel(dir: string, name: string): string {
  return dir === '.' || dir === '' ? name : `${dir}/${name}`;
}
