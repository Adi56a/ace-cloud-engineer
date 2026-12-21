import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import type { CheckReport, Severity } from '@ace/schemas';

export interface Project {
  id: string;
  name: string;
  path: string;
  addedAt: string;
  lastScore?: number | undefined;
  lastCheckedAt?: string | undefined;
}

export interface HistoryEntry {
  at: string;
  score: number;
  counts: Record<Severity, number>;
}

interface StoreData {
  version: 1;
  projects: Project[];
  history: Record<string, HistoryEntry[]>;
}

const MAX_HISTORY = 200;

/** Per-user data directory. Override with ACE_HOME (used by tests). */
export function aceHome(): string {
  if (process.env.ACE_HOME) return process.env.ACE_HOME;
  if (process.platform === 'win32')
    return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'ace');
  if (process.platform === 'darwin')
    return join(homedir(), 'Library', 'Application Support', 'ace');
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'ace');
}

/** Local list of projects and their score history. Stored only on this computer. */
export class ProjectStore {
  private data: StoreData = { version: 1, projects: [], history: {} };
  private readonly path: string;

  private constructor(dir: string) {
    this.path = join(dir, 'projects.json');
  }

  static async open(dir = aceHome()): Promise<ProjectStore> {
    const store = new ProjectStore(dir);
    await mkdir(dir, { recursive: true });
    try {
      const parsed = JSON.parse(await readFile(store.path, 'utf8')) as StoreData;
      if (parsed.version === 1 && Array.isArray(parsed.projects)) store.data = parsed;
    } catch {
      // first run or unreadable file: start empty
    }
    return store;
  }

  /** Path of the backing JSON file. */
  file(): string {
    return this.path;
  }

  list(): Project[] {
    return [...this.data.projects].sort((a, b) =>
      (b.lastCheckedAt ?? b.addedAt).localeCompare(a.lastCheckedAt ?? a.addedAt),
    );
  }

  get(id: string): Project | undefined {
    return this.data.projects.find((p) => p.id === id);
  }

  async add(path: string): Promise<Project> {
    const abs = resolve(path);
    const st = await stat(abs).catch(() => null);
    if (!st?.isDirectory()) throw new Error(`Not a folder: ${abs}`);
    const existing = this.data.projects.find((p) => samePath(p.path, abs));
    if (existing) return existing;
    const project: Project = {
      id: randomUUID(),
      name: basename(abs) || abs,
      path: abs,
      addedAt: new Date().toISOString(),
    };
    this.data.projects.push(project);
    await this.save();
    return project;
  }

  async remove(id: string): Promise<void> {
    this.data.projects = this.data.projects.filter((p) => p.id !== id);
    delete this.data.history[id];
    await this.save();
  }

  history(id: string): HistoryEntry[] {
    return this.data.history[id] ?? [];
  }

  async record(id: string, report: CheckReport): Promise<void> {
    const project = this.get(id);
    if (!project) return;
    project.lastScore = report.score;
    project.lastCheckedAt = report.scannedAt;
    const list = this.data.history[id] ?? [];
    list.push({ at: report.scannedAt, score: report.score, counts: report.counts });
    this.data.history[id] = list.slice(-MAX_HISTORY);
    await this.save();
  }

  private async save(): Promise<void> {
    const tmp = `${this.path}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    await rename(tmp, this.path);
  }
}

function samePath(a: string, b: string): boolean {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}
