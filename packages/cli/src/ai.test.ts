import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { aiStatus, loadAIConfig, loadKey, removeAI, saveAI } from './ai.js';

let home: string;
beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), 'ace-ai-'));
  process.env.ACE_HOME = home;
});

describe('AI settings', () => {
  it('is off by default and rejects bad settings', async () => {
    expect((await aiStatus()).config).toBeNull();
    await expect(saveAI({ provider: 'openai-compatible', model: 'm' })).rejects.toThrow(/base URL/);
    expect(await loadAIConfig()).toBeNull();
  });

  it.runIf(process.platform === 'win32')(
    'encrypts the key, and forgets it when the destination changes',
    async () => {
      const key = 'test-key-1234567890';
      const a = { provider: 'openai-compatible', model: 'm', baseUrl: 'https://a.example.com/v1' };
      expect(await loadKey(await saveAI(a, key))).toBe(key);
      for (const f of readdirSync(home))
        expect(readFileSync(join(home, f), 'utf8')).not.toContain(key);
      expect(JSON.stringify(await aiStatus())).not.toContain(key);
      await saveAI({ ...a, model: 'other' });
      expect((await aiStatus()).keySaved).toBe(true);
      await saveAI({ ...a, baseUrl: 'https://b.example.com/v1' });
      expect((await aiStatus()).keySaved).toBe(false);
      await removeAI();
      expect((await aiStatus()).config).toBeNull();
    },
    130_000,
  );
});
