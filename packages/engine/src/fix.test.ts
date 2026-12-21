import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyFixes } from './fix.js';

describe('applyFixes', () => {
  it('refuses to overwrite a file that changed after the check', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ace-fix-'));
    try {
      await writeFile(join(dir, 'a.txt'), 'changed');
      await expect(
        applyFixes(dir, [{ path: 'a.txt', before: 'original', after: 'new' }]),
      ).rejects.toThrow(/changed/);
      expect(await readFile(join(dir, 'a.txt'), 'utf8')).toBe('changed');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('refuses paths outside the project', async () => {
    await expect(
      applyFixes(tmpdir(), [{ path: '../evil.txt', before: null, after: 'x' }]),
    ).rejects.toThrow(/unsafe/);
  });
});
