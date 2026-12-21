import { z } from 'zod';

export const Pillar = z.enum(['security', 'configuration', 'reliability', 'observability', 'cost']);
export type Pillar = z.infer<typeof Pillar>;

export const Severity = z.enum(['critical', 'high', 'medium', 'low', 'info']);
export type Severity = z.infer<typeof Severity>;

export const Finding = z.object({
  ruleId: z.string().regex(/^ACE-[A-Z]{3}-\d{3}$/, 'Rule IDs look like ACE-SEC-001'),
  pillar: Pillar,
  severity: Severity,
  service: z.string().optional(),
  file: z.string().optional(),
  line: z.number().int().positive().optional(),
  message: z.string().min(1),
  fixAvailable: z.boolean().default(false),
  status: z.enum(['open', 'fixed', 'accepted-risk']).default('open'),
});
export type Finding = z.infer<typeof Finding>;
