import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** Remembers used nonces until they expire, so a signed request can run only once. */
export class NonceStore {
  private used = new Map<string, number>();

  private constructor(private readonly file: string) {}

  static async open(file: string): Promise<NonceStore> {
    const store = new NonceStore(file);
    try {
      const data = JSON.parse(await readFile(file, 'utf8')) as Record<string, number>;
      store.used = new Map(Object.entries(data));
    } catch {
      // first use
    }
    return store;
  }

  has(nonce: string): boolean {
    return this.used.has(nonce);
  }

  /** Marks the nonce used. Returns false if it was already used. */
  async consume(nonce: string, expiresAt: Date, now = new Date()): Promise<boolean> {
    for (const [n, exp] of this.used) if (exp < now.getTime()) this.used.delete(n);
    if (this.used.has(nonce)) return false;
    this.used.set(nonce, expiresAt.getTime());
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(Object.fromEntries(this.used)), 'utf8');
    await rename(tmp, this.file);
    return true;
  }
}
