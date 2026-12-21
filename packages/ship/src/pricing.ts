/**
 * AWS list prices used for estimates (USD, us-east-1, checked 2026-12). Estimates only: the user's bill
 * is the source of truth. Update together with docs/ARCHITECTURE.md §12.
 */
export const PRICES = {
  hoursPerMonth: 730,
  appRunner: {
    /** Provisioned (idle) memory, per GB-hour. Billed whenever the service exists and is not paused. */
    memoryGbHour: 0.007,
    /** Active vCPU, per vCPU-hour (only while handling requests). */
    vcpuHour: 0.064,
  },
  ecr: { storageGbMonth: 0.1, freeGbMonth12mo: 0.5 },
  s3: { storageGbMonth: 0.023 },
  secretsManager: { perSecretMonth: 0.4 },
  cloudwatchLogs: { ingestGb: 0.5 },
} as const;

export const round2 = (n: number) => Math.round(n * 100) / 100;
