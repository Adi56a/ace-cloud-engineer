import { z } from 'zod';

/** Where a value in the App Model came from. */
export const ValueSource = z.enum(['detected', 'ai', 'user']);
export type ValueSource = z.infer<typeof ValueSource>;

export const Stack = z.enum(['nextjs', 'node', 'vite-static', 'fastapi', 'python', 'unknown']);
export type Stack = z.infer<typeof Stack>;

export const PackageManager = z.enum(['npm', 'pnpm', 'yarn', 'bun', 'pip', 'poetry', 'uv']);
export type PackageManager = z.infer<typeof PackageManager>;

export const EnvVar = z.object({
  name: z.string().min(1),
  secret: z.boolean(),
  /** True when the variable is exposed to browser code (NEXT_PUBLIC_, VITE_, REACT_APP_). */
  public: z.boolean().default(false),
  source: ValueSource,
});
export type EnvVar = z.infer<typeof EnvVar>;

export const Service = z.object({
  /** Path of the service relative to the repository root ("." for the root). */
  path: z.string(),
  stack: Stack,
  frameworks: z.array(z.string()).default([]),
  packageManager: PackageManager.optional(),
  build: z.string().optional(),
  start: z.string().optional(),
  port: z.number().int().min(1).max(65535).optional(),
  health: z.string().optional(),
  databases: z.array(z.string()).default([]),
  env: z.array(EnvVar).default([]),
  /** 0..1 — how sure the detector is about this service. */
  confidence: z.number().min(0).max(1),
});
export type Service = z.infer<typeof Service>;

export const AppModel = z.object({
  version: z.literal(1),
  name: z.string().min(1),
  monorepo: z.boolean().default(false),
  services: z.record(z.string(), Service),
});
export type AppModel = z.infer<typeof AppModel>;
