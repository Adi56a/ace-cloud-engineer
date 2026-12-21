import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { canonicalJson, sha256 } from './canonical.js';

export interface AuditEntry {
  seq: number;
  at: string;
  event: string;
  data: Record<string, unknown>;
  /** Hash of the previous entry ("0"×64 for the first). */
  prev: string;
  hash: string;
}

const GENESIS = '0'.repeat(64);
const SECRETISH = /(secret|token|password|passwd|private|credential|api[_-]?key|signature)/i;

/** Removes anything that looks like a secret value (docs/SECURITY.md: no secrets in audit events). */
export function redact(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (SECRETISH.test(k)) out[k] = '[redacted]';
    else if (v && typeof v === 'object' && !Array.isArray(v))
      out[k] = redact(v as Record<string, unknown>);
    else out[k] = v;
  }
  return out;
}

function entryHash(e: Omit<AuditEntry, 'hash'>): string {
  return sha256(canonicalJson(e));
}

async function readEntries(file: string): Promise<AuditEntry[]> {
  let text = '';
  try {
    text = await readFile(file, 'utf8');
  } catch {
    return [];
  }
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as AuditEntry);
}

/** Append-only, hash-chained audit log (JSON lines). Editing or deleting a line breaks the chain. */
export class AuditLog {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(readonly file: string) {}

  append(event: string, data: Record<string, unknown>): Promise<AuditEntry> {
    const run = async () => {
      const entries = await readEntries(this.file);
      const last = entries[entries.length - 1];
      const base = {
        seq: (last?.seq ?? 0) + 1,
        at: new Date().toISOString(),
        event,
        data: redact(data),
        prev: last?.hash ?? GENESIS,
      };
      const entry: AuditEntry = { ...base, hash: entryHash(base) };
      await mkdir(dirname(this.file), { recursive: true });
      await appendFile(this.file, `${JSON.stringify(entry)}\n`, 'utf8');
      return entry;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  entries(): Promise<AuditEntry[]> {
    return readEntries(this.file);
  }

  /** Returns null when intact, or the first broken sequence number and why. */
  async verify(): Promise<{ seq: number; reason: string } | null> {
    let prev = GENESIS;
    let seq = 0;
    let entries: AuditEntry[];
    try {
      entries = await readEntries(this.file);
    } catch {
      return { seq: 0, reason: 'log is not valid JSON lines' };
    }
    for (const e of entries) {
      seq++;
      const { hash, ...rest } = e;
      if (e.seq !== seq) return { seq, reason: 'sequence gap (entry removed or reordered)' };
      if (e.prev !== prev) return { seq, reason: 'chain broken (previous entry changed)' };
      if (entryHash(rest) !== hash) return { seq, reason: 'entry was modified' };
      prev = hash;
    }
    return null;
  }
}
