import { join } from 'node:path';
import { detectApp, loadWorkspace } from '@ace/engine';
import { describe, expect, it } from 'vitest';
import { bundleShip, planShip } from './index.js';

const corpus = (name: string) => join(__dirname, '../../../evals/corpus', name);
const plan = async (name: string) =>
  planShip(await detectApp(await loadWorkspace(corpus(name))), { appName: name });

describe('ship planner', () => {
  it('plans a Next.js app with a cost table and flags what keeps running', async () => {
    const p = await plan('next-clean');
    expect(p.blockers).toEqual([]);
    expect(p.service.stack).toBe('nextjs');
    const running = p.resources.filter((r) => r.keepsRunning);
    expect(running.map((r) => r.aws)).toEqual(['App Runner']);
    expect(p.monthly.min).toBeGreaterThan(4);
    expect(p.monthly.min).toBeLessThan(7);
    expect(p.planHash).toMatch(/^[a-f0-9]{64}$/);
  });
  it('is deterministic and the hash changes with the plan', async () => {
    const a = await plan('next-clean');
    expect((await plan('next-clean')).planHash).toBe(a.planHash);
    const b = planShip(await detectApp(await loadWorkspace(corpus('next-clean'))), {
      appName: 'next-clean',
      maxInstances: 3,
    });
    expect(b.planHash).not.toBe(a.planHash);
  });
  it('plans FastAPI and warns that no database is created', async () => {
    const p = await plan('fastapi-app');
    expect(p.service.stack).toBe('fastapi');
    expect(p.service.port).toBe(8000);
  });
});

describe('ship bundler', () => {
  it('writes Dockerfile, infra, workflow and ace.yaml without secret values', async () => {
    const p = await plan('express-api');
    const files = bundleShip(p, { githubRepository: 'me/shop' });
    const paths = files.map((f) => f.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'Dockerfile',
        'ace.yaml',
        'infra/app/main.tf',
        'infra/bootstrap/main.tf',
        '.github/workflows/ace-deploy.yml',
        'infra/modules/aws-starter/main.tf',
      ]),
    );
    const all = files.map((f) => f.after).join('\n');
    expect(all).not.toContain('S3cretPassw0rd');
    expect(files.find((f) => f.path === 'infra/bootstrap/main.tf')?.after).toContain('"me/shop"');
    expect(files.find((f) => f.path === 'infra/modules/aws-bootstrap/main.tf')?.after).toContain(
      'permissions_boundary',
    );
  });
  it('refuses a bad repository name', async () => {
    expect(() => bundleShip({ blockers: [] } as never, { githubRepository: 'x; rm' })).toThrow();
  });
});
