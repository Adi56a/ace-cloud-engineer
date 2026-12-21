/**
 * AWS list prices used for estimates (USD, us-east-1, checked 2026-12). Estimates only: the user's bill
 * is the source of truth. Update together with docs/ARCHITECTURE.md §12.
 */
export const PRICES = {
  hoursPerMonth: 730,
  lambda: {
    /** x86, per GB-second of run time. */
    gbSecond: 0.0000166667,
    perMillionRequests: 0.2,
    /** Always-free tier, every month (not only the first 12 months). */
    freeGbSeconds: 400_000,
    freeRequests: 1_000_000,
  },
  ssm: { standardParameter: 0 },
  ecr: { storageGbMonth: 0.1, freeGbMonth12mo: 0.5 },
  s3: { storageGbMonth: 0.023 },
  secretsManager: { perSecretMonth: 0.4 },
  cloudwatchLogs: { ingestGb: 0.5 },
} as const;

export const round2 = (n: number) => Math.round(n * 100) / 100;
