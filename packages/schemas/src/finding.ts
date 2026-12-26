import { z } from 'zod';

export const Pillar = z.enum(['security', 'configuration', 'reliability', 'observability', 'cost']);
export type Pillar = z.infer<typeof Pillar>;

export const Severity = z.enum(['critical', 'high', 'medium', 'low', 'info']);
export type Severity = z.infer<typeof Severity>;

export const FixKind = z.enum(['auto', 'guided', 'none']);
export type FixKind = z.infer<typeof FixKind>;

export const Finding = z.object({
  /** Stable id for this occurrence: `<ruleId>:<file>:<line>` (or `<ruleId>:<service>`). */
  id: z.string().optional(),
  ruleId: z.string().regex(/^ACE-[A-Z]{3}-\d{3}$/, 'Rule IDs look like ACE-SEC-001'),
  pillar: Pillar,
  severity: Severity,
  title: z.string().optional(),
  service: z.string().optional(),
  file: z.string().optional(),
  line: z.number().int().positive().optional(),
  message: z.string().min(1),
  /** Short, already-masked evidence (never a full secret). */
  evidence: z.string().optional(),
  fixAvailable: z.boolean().default(false),
  status: z.enum(['open', 'fixed', 'accepted-risk']).default('open'),
});
export type Finding = z.infer<typeof Finding>;

export const PillarScore = z.object({
  pillar: Pillar,
  score: z.number().min(0).max(100),
  findings: z.number().int().min(0),
});
export type PillarScore = z.infer<typeof PillarScore>;

export const CheckReport = z.object({
  version: z.literal(1),
  tool: z.object({ name: z.literal('ace'), version: z.string() }),
  root: z.string(),
  scannedAt: z.string(),
  durationMs: z.number(),
  filesScanned: z.number().int(),
  score: z.number().min(0).max(100),
  pillars: z.array(PillarScore),
  counts: z.record(Severity, z.number().int()),
  findings: z.array(Finding),
  /** Limits of this check that the reader must know about. */
  notes: z.array(z.string()).optional(),
});
export type CheckReport = z.infer<typeof CheckReport>;
