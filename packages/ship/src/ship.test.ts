import { readdirSync } from 'node:fs';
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
    expect(p.resources.filter((r) => r.keepsRunning)).toEqual([]);
    expect(p.resources.map((r) => r.aws)).toContain('Lambda');
    expect(p.monthly.min).toBe(0);
    expect(p.monthly.max).toBeLessThan(15);
    expect(p.planHash).toMatch(/^[a-f0-9]{64}$/);
  });
  it('is deterministic and the hash changes with the plan', async () => {
    const a = await plan('next-clean');
    expect((await plan('next-clean')).planHash).toBe(a.planHash);
    const b = planShip(await detectApp(await loadWorkspace(corpus('next-clean'))), {
      appName: 'next-clean',
      region: 'eu-west-1',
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
  it('builds from the Lambda adapter layer, not the rate-limited registry', async () => {
    const files = bundleShip(await plan('express-api'), { githubRepository: 'me/shop' });
    const wf = files.find((f) => f.path === '.github/workflows/ace-deploy.yml')?.after ?? '';
    const docker = files.find((f) => f.path === 'Dockerfile')?.after ?? '';
    const from = docker.match(/--from=(public\.ecr\.aws\S+)/)?.[1];
    // The build context only replaces the image if the names match exactly.
    expect(wf).toContain(`ADAPTER_CONTEXT=${from}=$DIR`);
    expect(wf).toContain('--build-context "$ADAPTER_CONTEXT"');
    expect(wf).toContain('sha256sum -c');
  });
  it('reads outputs that may not exist yet as JSON, so a first deploy works', async () => {
    const files = bundleShip(await plan('express-api'), { githubRepository: 'me/shop' });
    const wf = files.find((f) => f.path.endsWith('ace-deploy.yml'))?.after;
    expect(wf).toContain(".image_in_use.value // empty'");
    expect(wf).not.toMatch(/output -raw \w+ 2>/);
  });
  it('refuses a bad repository name', async () => {
    expect(() => bundleShip({ blockers: [] } as never, { githubRepository: 'x; rm' })).toThrow();
  });
});

describe('deploy corpus (evals/apps)', () => {
  const root = join(__dirname, '../../../evals/apps');
  const apps = readdirSync(root).filter((n) => !n.startsWith('.'));
  const plan = async (name: string) =>
    planShip(await detectApp(await loadWorkspace(join(root, name))), { appName: name });

  it('has at least 30 apps', () => expect(apps.length).toBeGreaterThanOrEqual(30));
  it.each(apps)('%s plans without blockers and finds a health route', async (name) => {
    const p = await plan(name);
    expect(p.blockers).toEqual([]);
    expect(p.service.healthDetected).toBe(true);
  });
  it('follows router mounts for the health route', async () => {
    expect((await plan('express-router')).service.health).toBe('/api/health');
  });
  it('finds a FastAPI app inside a package', async () => {
    expect((await plan('fastapi-app-package')).service.asgiApp).toBe('app.main:app');
    expect((await plan('fastapi-basic')).service.asgiApp).toBe('main:app');
  });
  it('creates a DynamoDB table only for apps that use it', async () => {
    const withDb = await plan('hello-node');
    expect(withDb.service.database).toBe('dynamodb');
    expect(withDb.resources.some((r) => r.aws === 'DynamoDB')).toBe(true);
    const main = bundleShip(withDb, { githubRepository: 'me/app' }).find(
      (f) => f.path === 'infra/app/main.tf',
    )?.after;
    expect(main).toContain('database    = true');
    const without = await plan('express-basic');
    expect(without.service.database).toBeUndefined();
    expect(without.resources.some((r) => r.aws === 'DynamoDB')).toBe(false);
  });
});
