import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ActionRequest, Approval } from '@ace/schemas';

export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'executed' | 'failed';

export interface StoredRequest {
  request: ActionRequest;
  status: RequestStatus;
  approval?: Approval | undefined;
  note?: string | undefined;
}

/** Pending and decided Action Requests, one JSON file each, in the ACE data folder. */
export class RequestStore {
  constructor(private readonly dir: string) {}

  private file(id: string): string {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Invalid request id');
    return join(this.dir, `${id}.json`);
  }

  async save(entry: StoredRequest): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const file = this.file(entry.request.id);
    await writeFile(`${file}.tmp`, JSON.stringify(entry, null, 2), 'utf8');
    await rename(`${file}.tmp`, file);
  }

  async get(id: string): Promise<StoredRequest | undefined> {
    try {
      const raw = JSON.parse(await readFile(this.file(id), 'utf8')) as StoredRequest;
      return {
        ...raw,
        request: ActionRequest.parse(raw.request),
        approval: raw.approval ? Approval.parse(raw.approval) : undefined,
      };
    } catch {
      return undefined;
    }
  }

  /** Accepts a full id or a unique prefix (at least 6 characters). */
  async find(idOrPrefix: string): Promise<StoredRequest | undefined> {
    const all = await this.list();
    const hits = all.filter((e) => e.request.id.startsWith(idOrPrefix.toLowerCase()));
    return idOrPrefix.length >= 6 && hits.length === 1
      ? hits[0]
      : all.find((e) => e.request.id === idOrPrefix);
  }

  async list(): Promise<StoredRequest[]> {
    let names: string[] = [];
    try {
      names = (await readdir(this.dir)).filter((n) => n.endsWith('.json'));
    } catch {
      return [];
    }
    const out: StoredRequest[] = [];
    for (const n of names) {
      const e = await this.get(n.slice(0, -5));
      if (e) out.push(e);
    }
    return out.sort((a, b) => b.request.createdAt.localeCompare(a.request.createdAt));
  }

  async remove(id: string): Promise<void> {
    await rm(this.file(id), { force: true });
  }
}
