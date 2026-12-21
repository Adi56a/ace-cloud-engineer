import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectService } from './detect.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ace-detect-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const writePkg = (pkg: object) => writeFile(join(dir, 'package.json'), JSON.stringify(pkg));

describe('detectService', () => {
  it('returns null when there is no package.json', async () => {
    expect(await detectService(dir)).toBeNull();
  });

  it('detects a Next.js app with pnpm', async () => {
    await writePkg({
      dependencies: { next: '15.0.0' },
      scripts: { build: 'next build', start: 'next start' },
    });
    await writeFile(join(dir, 'pnpm-lock.yaml'), '');
    const s = await detectService(dir);
    expect(s?.stack).toBe('nextjs');
    expect(s?.packageManager).toBe('pnpm');
    expect(s?.build).toBe('pnpm run build');
    expect(s?.start).toBe('pnpm start');
  });

  it('detects a Vite static site', async () => {
    await writePkg({ devDependencies: { vite: '7.0.0' } });
    expect((await detectService(dir))?.stack).toBe('vite-static');
  });

  it('detects an Express API', async () => {
    await writePkg({ dependencies: { express: '5.0.0' } });
    const s = await detectService(dir);
    expect(s?.stack).toBe('node');
    expect(s?.confidence).toBeGreaterThan(0.5);
  });
});
