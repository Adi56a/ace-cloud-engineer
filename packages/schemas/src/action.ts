import { z } from 'zod';

/** Allow-list of actions an executor will ever run (docs/SECURITY.md §1.1 rule 4). */
export const ActionType = z.enum([
  'fix.apply',
  'ship.bundle',
  'deploy.create',
  'deploy.rollback',
  'service.scale',
  'secret.rotate',
  'infra.setup',
  'infra.destroy',
]);
export type ActionType = z.infer<typeof ActionType>;

export const Environment = z.enum(['local', 'preview', 'production']);
export type Environment = z.infer<typeof Environment>;

/** 1 read · 2 low-risk write · 3 high-risk write · 4 destructive (docs/SECURITY.md). */
export const RiskLevel = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type RiskLevel = z.infer<typeof RiskLevel>;

export const ActionRequest = z.object({
  version: z.literal(1),
  id: z.string().uuid(),
  type: ActionType,
  environment: Environment,
  /** Name of the thing acted on (service, stack, repo path). Typed back by the user for level 4. */
  target: z.string().min(1).max(200),
  params: z.record(z.string(), z.union([z.string().max(500), z.number(), z.boolean()])),
  risk: RiskLevel,
  /** sha256 (hex) of the exact plan or diff being approved. */
  planHash: z.string().regex(/^[a-f0-9]{64}$/),
  reason: z.string().max(1000),
  requestedBy: z.enum(['human', 'agent', 'ci']),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  nonce: z.string().regex(/^[a-f0-9]{32}$/),
});
export type ActionRequest = z.infer<typeof ActionRequest>;

export const Approval = z.object({
  requestId: z.string().uuid(),
  approvedBy: z.string().min(1).max(200),
  approvedAt: z.string().datetime(),
  keyId: z.string().regex(/^[a-f0-9]{16}$/),
  /** base64 Ed25519 signature over the canonical JSON of the request. */
  signature: z.string().min(1),
});
export type Approval = z.infer<typeof Approval>;
