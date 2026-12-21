import { randomBytes, randomUUID } from 'node:crypto';
import { ActionRequest, type ActionType, Approval, type Environment } from '@ace/schemas';
import { canonicalJson } from './canonical.js';
import { keyIdOf, type SigningKey, verifySignature } from './keys.js';
import type { NonceStore } from './nonces.js';
import { classify, requirement, validateParams } from './policy.js';

export interface NewRequest {
  type: ActionType;
  environment: Environment;
  target: string;
  params?: Record<string, string | number | boolean>;
  planHash: string;
  reason: string;
  requestedBy: ActionRequest['requestedBy'];
  /** Minutes until the request expires (default 15, max 24 h). */
  ttlMinutes?: number;
}

export class PolicyError extends Error {}

/** Builds an Action Request. Risk is always computed here, never taken from the caller. */
export function createRequest(input: NewRequest, now = new Date()): ActionRequest {
  const params = input.params ?? {};
  const errors = validateParams(input.type, params);
  if (errors.length) throw new PolicyError(errors.join(' '));
  const risk = classify(input.type, input.environment);
  if (input.requestedBy === 'agent' && !requirement(risk).agentMayRequest) {
    throw new PolicyError(`AI agents may not request ${input.type}; a person must start it.`);
  }
  const ttl = Math.min(Math.max(input.ttlMinutes ?? 15, 1), 24 * 60);
  return ActionRequest.parse({
    version: 1,
    id: randomUUID(),
    type: input.type,
    environment: input.environment,
    target: input.target,
    params,
    risk,
    planHash: input.planHash,
    reason: input.reason,
    requestedBy: input.requestedBy,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + ttl * 60_000).toISOString(),
    nonce: randomBytes(16).toString('hex'),
  });
}

/** Signs a request after a human said yes. Level 4 needs `confirm` equal to the target name. */
export function approve(
  request: ActionRequest,
  key: SigningKey,
  opts: { approvedBy: string; confirm?: string | undefined },
  now = new Date(),
): Approval {
  const req = ActionRequest.parse(request);
  if (new Date(req.expiresAt) <= now)
    throw new PolicyError('This request has expired. Create a new one.');
  if (requirement(req.risk).approval === 'confirm' && opts.confirm !== req.target) {
    throw new PolicyError(`This is destructive. Type the target name "${req.target}" to confirm.`);
  }
  return Approval.parse({
    requestId: req.id,
    approvedBy: opts.approvedBy,
    approvedAt: now.toISOString(),
    keyId: key.keyId,
    signature: key.sign(canonicalJson(req)),
  });
}

export type VerifyResult = { ok: true } | { ok: false; reason: string };

/**
 * Executor-side check, run immediately before acting. Verifies the signature with a trusted key,
 * expiry, plan hash, re-evaluates policy locally, then consumes the nonce (single use).
 */
export async function verifyAndConsume(
  request: unknown,
  approval: unknown,
  opts: { trustedKeys: readonly string[]; nonces: NonceStore; expectedPlanHash: string },
  now = new Date(),
): Promise<VerifyResult> {
  const req = ActionRequest.safeParse(request);
  const appr = Approval.safeParse(approval);
  if (!req.success) return { ok: false, reason: 'Malformed action request.' };
  if (!appr.success) return { ok: false, reason: 'Malformed approval.' };
  const r = req.data;
  const a = appr.data;
  if (a.requestId !== r.id) return { ok: false, reason: 'Approval is for a different request.' };
  const key = opts.trustedKeys.find((k) => keyIdOf(k) === a.keyId);
  if (!key) return { ok: false, reason: 'Approval was signed by an unknown key.' };
  if (!verifySignature(key, canonicalJson(r), a.signature))
    return { ok: false, reason: 'Invalid signature.' };
  if (new Date(r.expiresAt) <= now) return { ok: false, reason: 'Request expired.' };
  if (r.planHash !== opts.expectedPlanHash)
    return { ok: false, reason: 'The plan changed after it was approved.' };
  if (classify(r.type, r.environment) !== r.risk)
    return { ok: false, reason: 'Risk level does not match policy.' };
  const errors = validateParams(r.type, r.params);
  if (errors.length) return { ok: false, reason: errors.join(' ') };
  if (!(await opts.nonces.consume(r.nonce, new Date(r.expiresAt), now))) {
    return { ok: false, reason: 'This approval was already used.' };
  }
  return { ok: true };
}
