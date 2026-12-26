import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCheck } from '@ace/engine';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cloneRepo } from './github.js';
import { createSample } from './sample.js';
import { isConnected, shipWrite } from './wizard.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ace-app-'));
  process.env.ACE_PROJECTS = dir;
});
afterEach(async () => {
  delete process.env.ACE_PROJECTS;
  await rm(dir, { recursive: true, force: true });
});

describe('sample app', () => {
  it('has problems ACE can show and keeps the changes made to it', async () => {
    const path = await createSample(dir);
    const { report } = await runCheck(path);
    expect(report.findings.map((f) => f.ruleId)).toEqual(
      expect.arrayContaining(['ACE-CFG-001', 'ACE-CFG-003', 'ACE-CFG-004', 'ACE-REL-003']),
    );
    expect(report.findings.some((f) => f.fixAvailable)).toBe(true);
    await writeFile(join(path, 'server.js'), 'changed');
    await createSample(dir);
    expect(await readFile(join(path, 'server.js'), 'utf8')).toBe('changed');
  });
});

describe('GitHub import', () => {
  it('accepts only owner/name and never touches another folder of that name', async () => {
    for (const bad of ['', 'x', '../x', 'a/..', '--upload-pack=x/y', 'a/b/c', 'https://x.y/z'])
      await expect(cloneRepo(bad)).rejects.toThrow(/Not a GitHub repository/);
    await mkdir(join(dir, 'app'));
    await expect(cloneRepo('someone/app')).rejects.toThrow(/different project/);
    await mkdir(join(dir, 'app/.git'));
    await writeFile(
      join(dir, 'app/.git/config'),
      '[remote "origin"]\n\turl = https://github.com/Someone/app.git\n',
    );
    expect(await cloneRepo('someone/app')).toBe(join(dir, 'app'));
    await expect(cloneRepo('other/app')).rejects.toThrow(/different project/);
  });
});

describe('deploy wizard', () => {
  it('writes nothing when the app changed after the plan was shown', async () => {
    const path = await createSample(dir);
    await expect(shipWrite(path, { planHash: 'old' })).rejects.toThrow(/changed since/);
    await expect(shipWrite(path, {})).rejects.toThrow(/changed since/);
  });

  it('shows AWS as connected only while the setup exists', async () => {
    const file = join(dir, 'infra/bootstrap/terraform.tfstate');
    expect(await isConnected(dir)).toBe(false);
    await mkdir(join(dir, 'infra/bootstrap'), { recursive: true });
    await writeFile(file, JSON.stringify({ resources: [{ mode: 'managed' }] }));
    expect(await isConnected(dir)).toBe(true);
    await writeFile(file, JSON.stringify({ resources: [] }));
    expect(await isConnected(dir)).toBe(false);
  });
});
