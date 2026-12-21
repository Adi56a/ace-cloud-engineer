import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLog,
  approve,
  createRequest,
  loadOrCreateKey,
  NonceStore,
  PolicyError,
  type SigningKey,
  sha256,
  verifyAndConsume,
} from './index.js';

const PLAN = sha256('plan v1');
let dir: string;
let key: SigningKey;
let nonces: NonceStore;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ace-safety-'));
  key = await loadOrCreateKey(dir);
  nonces = await NonceStore.open(join(dir, 'nonces.json'));
});

const deploy = (over: Partial<Parameters<typeof createRequest>[0]> = {}) =>
  createRequest({
    type: 'deploy.create',
    environment: 'production',
    target: 'shop-api',
    params: { image: 'ecr/shop:abc123' },
    planHash: PLAN,
    reason: 'release',
    requestedBy: 'human',
    ...over,
  });

describe('policy', () => {
  it('computes risk from type and environment', () => {
    expect(deploy().risk).toBe(3);
    expect(deploy({ environment: 'preview' }).risk).toBe(2);
  });
  it('rejects unknown or invalid parameters', () => {
    expect(() => deploy({ params: { image: 'x', shell: 'rm -rf /' } })).toThrow(PolicyError);
    expect(() => deploy({ params: { image: 'a b; c' } })).toThrow(PolicyError);
    expect(() => deploy({ params: {} })).toThrow(/required/);
  });
  it('never lets an AI agent request a destructive action', () => {
    expect(() =>
      createRequest({
        type: 'infra.destroy',
        environment: 'preview',
        target: 'stack',
        planHash: PLAN,
        reason: '',
        requestedBy: 'agent',
      }),
    ).toThrow(/agents may not/);
  });
});

describe('approval and execution check', () => {
  it('accepts a signed request exactly once', async () => {
    const req = deploy();
    const appr = approve(req, key, { approvedBy: 'me' });
    const opts = { trustedKeys: [key.publicKeyPem], nonces, expectedPlanHash: PLAN };
    expect(await verifyAndConsume(req, appr, opts)).toEqual({ ok: true });
    expect(await verifyAndConsume(req, appr, opts)).toEqual({
      ok: false,
      reason: 'This approval was already used.',
    });
  });
  it('rejects tampering, foreign keys, changed plans and expiry', async () => {
    const req = deploy();
    const appr = approve(req, key, { approvedBy: 'me' });
    const opts = { trustedKeys: [key.publicKeyPem], nonces, expectedPlanHash: PLAN };
    expect((await verifyAndConsume({ ...req, params: { image: 'evil:1' } }, appr, opts)).ok).toBe(
      false,
    );
    expect((await verifyAndConsume({ ...req, risk: 2 }, appr, opts)).ok).toBe(false);
    const other = await loadOrCreateKey(await mkdtemp(join(tmpdir(), 'ace-k2-')));
    expect(
      await verifyAndConsume(req, appr, { ...opts, trustedKeys: [other.publicKeyPem] }),
    ).toMatchObject({ ok: false });
    expect(
      await verifyAndConsume(req, appr, { ...opts, expectedPlanHash: sha256('v2') }),
    ).toMatchObject({
      reason: 'The plan changed after it was approved.',
    });
    const later = new Date(Date.now() + 16 * 60_000);
    expect(await verifyAndConsume(req, appr, opts, later)).toMatchObject({
      reason: 'Request expired.',
    });
  });
  it('requires typing the target name for destructive actions', () => {
    const req = createRequest({
      type: 'infra.destroy',
      environment: 'preview',
      target: 'shop-stack',
      planHash: PLAN,
      reason: '',
      requestedBy: 'human',
    });
    expect(() => approve(req, key, { approvedBy: 'me' })).toThrow(/Type the target name/);
    expect(approve(req, key, { approvedBy: 'me', confirm: 'shop-stack' }).requestId).toBe(req.id);
  });
  it('reuses the same key across runs', async () => {
    expect((await loadOrCreateKey(dir)).keyId).toBe(key.keyId);
  });
});

describe('audit log', () => {
  it('chains entries, redacts secrets and detects edits', async () => {
    const log = new AuditLog(join(dir, 'audit.jsonl'));
    await log.append('request.created', { id: 1, token: 'abc' });
    await Promise.all([log.append('a', {}), log.append('b', {}), log.append('c', {})]);
    expect(await log.verify()).toBeNull();
    const entries = await log.entries();
    expect(entries.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
    expect(entries[0]?.data.token).toBe('[redacted]');
    const text = await readFile(log.file, 'utf8');
    await writeFile(log.file, text.replace('"id":1', '"id":2'));
    expect(await log.verify()).toMatchObject({ seq: 1, reason: 'entry was modified' });
    await writeFile(
      log.file,
      text
        .split('\n')
        .filter((_, i) => i !== 1)
        .join('\n'),
    );
    expect(await log.verify()).toMatchObject({ seq: 2 });
  });
});
