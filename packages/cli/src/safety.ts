import { userInfo } from 'node:os';
import { join } from 'node:path';
import {
  AuditLog,
  approve,
  createRequest,
  loadOrCreateKey,
  type NewRequest,
  NonceStore,
  RequestStore,
  RISK_LABEL,
  type StoredRequest,
  sha256,
  verifyAndConsume,
} from '@ace/safety';
import { ActionType, Environment } from '@ace/schemas';
import { aceHome } from './store.js';

/** Local safety context: approval key, request store, nonce store and audit log in the ACE data folder. */
export async function openSafety() {
  const home = aceHome();
  return {
    key: await loadOrCreateKey(join(home, 'keys')),
    requests: new RequestStore(join(home, 'requests')),
    nonces: await NonceStore.open(join(home, 'nonces.json')),
    audit: new AuditLog(join(home, 'audit.jsonl')),
  };
}

const approver = () => {
  try {
    return userInfo().username;
  } catch {
    return 'local-user';
  }
};

/**
 * Runs a write action that a person started directly (CLI flag or a click in the UI): the request is
 * created, approved by that person with the local key, verified and consumed, then executed and audited.
 * Same path as remote approvals, so the executor check is always exercised.
 */
export async function runApproved<T>(
  input: Omit<NewRequest, 'requestedBy'>,
  execute: () => Promise<T>,
  /** What the person typed to confirm a destructive action; must match the target. */
  confirmation?: string | undefined,
): Promise<T> {
  const s = await openSafety();
  const request = createRequest({ ...input, requestedBy: 'human' });
  const approval = approve(request, s.key, {
    approvedBy: approver(),
    confirm: confirmation,
  });
  await s.audit.append('request.approved', {
    id: request.id,
    type: request.type,
    target: request.target,
    risk: request.risk,
    by: approval.approvedBy,
    how: 'direct',
  });
  const check = await verifyAndConsume(request, approval, {
    trustedKeys: [s.key.publicKeyPem],
    nonces: s.nonces,
    expectedPlanHash: input.planHash,
  });
  if (!check.ok) {
    await s.audit.append('request.blocked', { id: request.id, reason: check.reason });
    throw new Error(`Blocked by safety check: ${check.reason}`);
  }
  try {
    const result = await execute();
    await s.audit.append('action.executed', {
      id: request.id,
      type: request.type,
      target: request.target,
      planHash: request.planHash,
    });
    return result;
  } catch (e) {
    await s.audit.append('action.failed', {
      id: request.id,
      error: e instanceof Error ? e.message : String(e),
    });
    throw e;
  }
}

/** Approves or rejects a pending request. Shared by `ace requests` and the app's Approvals screen. */
export async function decideRequest(
  idOrPrefix: string,
  decision: 'approve' | 'reject',
  opts: { confirm?: string | undefined; how: 'cli' | 'app' },
): Promise<StoredRequest> {
  const s = await openSafety();
  const e = await s.requests.find(idOrPrefix);
  if (!e) throw new Error(`No request matches "${idOrPrefix}".`);
  if (e.status !== 'pending') throw new Error(`Request is already ${e.status}.`);
  if (new Date(e.request.expiresAt) <= new Date()) throw new Error('Request has expired.');
  if (decision === 'reject') {
    const next = { ...e, status: 'rejected' as const };
    await s.requests.save(next);
    await s.audit.append('request.rejected', { id: e.request.id, by: approver(), how: opts.how });
    return next;
  }
  const approval = approve(e.request, s.key, { approvedBy: approver(), confirm: opts.confirm });
  const next = { ...e, status: 'approved' as const, approval };
  await s.requests.save(next);
  await s.audit.append('request.approved', {
    id: e.request.id,
    by: approval.approvedBy,
    keyId: approval.keyId,
    how: opts.how,
  });
  return next;
}

const out = (s: string) => process.stdout.write(`${s}\n`);
const err = (s: string) => process.stderr.write(`${s}\n`);

function describe(e: StoredRequest): string {
  const r = e.request;
  const params = Object.entries(r.params)
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');
  const expired = new Date(r.expiresAt) <= new Date() && e.status === 'pending' ? ' (expired)' : '';
  return `${r.id.slice(0, 8)}  ${e.status.padEnd(8)}${expired}  ${r.type} → ${r.target} [${r.environment}]  risk ${r.risk} (${RISK_LABEL[r.risk]})  by ${r.requestedBy}${params ? `  ${params}` : ''}\n          ${r.reason}`;
}

export interface RequestFlags {
  env?: string | undefined;
  target?: string | undefined;
  param?: string[] | undefined;
  plan?: string | undefined;
  reason?: string | undefined;
  confirm?: string | undefined;
  agent?: boolean | undefined;
}

/** `ace requests [list|create|approve|reject|show] ...` */
export async function cmdRequests(
  sub: string | undefined,
  arg: string | undefined,
  flags: RequestFlags,
): Promise<number> {
  const s = await openSafety();
  switch (sub ?? 'list') {
    case 'list': {
      const all = await s.requests.list();
      if (!all.length) out('No action requests.');
      for (const e of all) out(describe(e));
      return 0;
    }
    case 'create': {
      const type = ActionType.safeParse(arg);
      const env = Environment.safeParse(flags.env ?? 'preview');
      if (!type.success)
        return fail(`Unknown action type. Allowed: ${ActionType.options.join(', ')}`);
      if (!env.success) return fail(`--env must be one of ${Environment.options.join(', ')}`);
      if (!flags.target) return fail('--target is required');
      const params: Record<string, string | number | boolean> = {};
      for (const p of flags.param ?? []) {
        const i = p.indexOf('=');
        if (i < 1) return fail(`--param must look like key=value (got "${p}")`);
        const raw = p.slice(i + 1);
        params[p.slice(0, i)] =
          raw === 'true' ? true : raw === 'false' ? false : /^-?\d+$/.test(raw) ? Number(raw) : raw;
      }
      const request = createRequest({
        type: type.data,
        environment: env.data,
        target: flags.target,
        params,
        planHash: flags.plan ?? sha256(`${type.data}:${flags.target}:${JSON.stringify(params)}`),
        reason: flags.reason ?? '',
        requestedBy: flags.agent ? 'agent' : 'human',
        ttlMinutes: 60,
      });
      await s.requests.save({ request, status: 'pending' });
      await s.audit.append('request.created', {
        id: request.id,
        type: request.type,
        target: request.target,
        risk: request.risk,
        by: request.requestedBy,
      });
      out(describe({ request, status: 'pending' }));
      out(
        `\nApprove with: ace requests approve ${request.id.slice(0, 8)}${request.risk === 4 ? ` --confirm ${request.target}` : ''}`,
      );
      return 0;
    }
    case 'show':
    case 'approve':
    case 'reject': {
      if (!arg) return fail('Give the request id (or its first 8 characters).');
      if (sub === 'show') {
        const e = await s.requests.find(arg);
        if (!e) return fail(`No request matches "${arg}".`);
        out(JSON.stringify(e, null, 2));
        return 0;
      }
      try {
        const done = await decideRequest(arg, sub === 'approve' ? 'approve' : 'reject', {
          confirm: flags.confirm,
          how: 'cli',
        });
        out(
          done.approval
            ? `Approved and signed (key ${done.approval.keyId}). Valid until ${done.request.expiresAt}, usable once.`
            : 'Rejected.',
        );
        return 0;
      } catch (e) {
        return fail(e instanceof Error ? e.message : String(e));
      }
    }
    default:
      return fail(`Unknown subcommand "${sub}". Use list, create, show, approve or reject.`);
  }
}

/** `ace audit [--verify]` */
export async function cmdAudit(verify: boolean): Promise<number> {
  const s = await openSafety();
  if (verify) {
    const broken = await s.audit.verify();
    if (broken) {
      err(`Audit log is NOT intact at entry ${broken.seq}: ${broken.reason}.`);
      return 1;
    }
    out(`Audit log intact (${(await s.audit.entries()).length} entries): ${s.audit.file}`);
    return 0;
  }
  const entries = await s.audit.entries();
  if (!entries.length) out('Audit log is empty.');
  for (const e of entries.slice(-50))
    out(`${String(e.seq).padStart(4)}  ${e.at}  ${e.event.padEnd(17)} ${JSON.stringify(e.data)}`);
  return 0;
}

function fail(msg: string): number {
  err(msg);
  return 2;
}
