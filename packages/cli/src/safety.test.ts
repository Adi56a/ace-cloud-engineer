import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

beforeAll(() => {
  process.env.ACE_HOME = mkdtempSync(join(tmpdir(), 'ace-test-'));
});

const request = {
  type: 'infra.destroy',
  environment: 'production',
  target: 'shop',
  params: { keepData: false },
  planHash: 'a'.repeat(64),
  reason: 'test',
} as const;

describe('runApproved', () => {
  it('deletes only when the typed name reaches the safety layer and matches', async () => {
    const { runApproved } = await import('./safety.js');
    const execute = vi.fn(async () => 'done');
    await expect(runApproved(request, execute)).rejects.toThrow(/Type the target name/);
    await expect(runApproved(request, execute, 'shpo')).rejects.toThrow(/Type the target name/);
    expect(execute).not.toHaveBeenCalled();
    await expect(runApproved(request, execute, 'shop')).resolves.toBe('done');
  });
});
